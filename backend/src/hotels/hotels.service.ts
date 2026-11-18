import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { HydratedDocument, Model, Types } from 'mongoose';
import { UsersService } from '../users/users.service';
import { UserRole } from '../users/schemas/user.schema';
import { BlockRoomPeriodDto } from './dto/block-room-period.dto';
import { CreateHotelDto } from './dto/create-hotel.dto';
import { CreateRoomDto } from './dto/create-room.dto';
import { HotelReviewsQueryDto } from './dto/hotel-reviews-query.dto';
import {
  HotelDetailsQueryDto,
  HotelAvailabilityQueryDto,
  SearchHotelsDto,
} from './dto/search-hotels.dto';
import { SetBookablePeriodsDto } from './dto/set-bookable-periods.dto';
import { UpdateHotelDto } from './dto/update-hotel.dto';
import { UpdateRoomDto } from './dto/update-room.dto';
import {
  DatePeriod,
  getCheapestQualifyingRoomPrice,
  hasOverlappingPeriods,
  isOverlappingPeriod,
  isWithinBookablePeriod,
} from './availability.utils';
import { Availability } from './schemas/availability.schema';
import { CancellationTier, Hotel } from './schemas/hotel.schema';
import { HotelReview } from './schemas/hotel-review.schema';
import { Room } from './schemas/room.schema';
import { HotelJwtPayload } from './hotels-auth.guard';

function escapedRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class HotelsService {
  constructor(
    @InjectModel(Hotel.name)
    private readonly hotelModel: Model<Hotel>,
    @InjectModel(Room.name)
    private readonly roomModel: Model<Room>,
    @InjectModel(HotelReview.name)
    private readonly hotelReviewModel: Model<HotelReview>,
    @InjectModel(Availability.name)
    private readonly availabilityModel: Model<Availability>,
    private readonly usersService: UsersService,
  ) {}

  async createHotel(dto: CreateHotelDto, actor: HotelJwtPayload) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only administrators can create hotels');
    }

    const moderator = dto.moderatorId ? await this.usersService.findById(dto.moderatorId) : null;
    if (dto.moderatorId && (!moderator || moderator.role !== UserRole.HOTEL_MODERATOR)) {
      throw new BadRequestException(
        'moderatorId must identify an existing moderator',
      );
    }

    if (moderator && (moderator.assignedProviderId || await this.hotelModel.exists({ moderatorId: moderator._id }))) {
      throw new ConflictException('This moderator is already assigned to a hotel');
    }

    this.validateCancellationTiers(dto.policy.cancellationTiers);
    return this.hotelModel.create({
      ...dto,
      moderatorId: dto.moderatorId ? new Types.ObjectId(dto.moderatorId) : null,
    });
  }

  async searchHotels(query: SearchHotelsDto) {
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    ) {
      throw new BadRequestException('minPrice cannot exceed maxPrice');
    }

    const period = this.getRequestedPeriod(
      query.checkIn,
      query.checkOut,
      true,
    );
    if (!period) {
      throw new BadRequestException('Both checkIn and checkOut are required');
    }
    if (!query.city && !query.country) {
      throw new BadRequestException('Provide a city or country to search');
    }
    const rooms = await this.roomModel
      .find({ isActive: true })
      .select('hotelId pricePerNight capacity')
      .exec();
    const availability = await this.availabilityModel
      .find({ roomId: { $in: rooms.map((room) => room._id) } })
      .exec();
    const blockedByRoom = new Map(
      availability.map((record) => [
        record.roomId.toString(),
        record,
      ]),
    );
    const availableRooms = rooms.filter((room) => {
      const record = blockedByRoom.get(room._id.toString());
      return (
        record &&
        isWithinBookablePeriod(period, record.bookablePeriods) &&
        !record.blockedPeriods.some((blocked) =>
          isOverlappingPeriod(period, blocked),
        )
      );
    });
    const roomsByHotel = new Map<string, typeof rooms>();
    for (const room of availableRooms) {
      const hotelId = room.hotelId.toString();
      const hotelRooms = roomsByHotel.get(hotelId) ?? [];
      hotelRooms.push(room);
      roomsByHotel.set(hotelId, hotelRooms);
    }

    const startingPriceByHotel = new Map<string, number>();
    for (const [hotelId, hotelRooms] of roomsByHotel) {
      const startingPrice = getCheapestQualifyingRoomPrice(
        hotelRooms,
        query.numberOfRooms,
        query.guests,
      );
      if (startingPrice !== undefined) {
        startingPriceByHotel.set(hotelId, startingPrice);
      }
    }

    const hotelFilter: Record<string, unknown> = { isActive: true };
    if (query.city) {
      hotelFilter.city = { $regex: escapedRegex(query.city), $options: 'i' };
    }
    if (query.country) {
      hotelFilter.country = {
        $regex: escapedRegex(query.country),
        $options: 'i',
      };
    }
    hotelFilter._id = {
      $in: [...startingPriceByHotel.keys()].map(
        (id) => new Types.ObjectId(id),
      ),
    };

    let hotels = await this.hotelModel.find(hotelFilter).exec();
    const minimumRating = query.minAverageRating;
    if (minimumRating !== undefined) {
      hotels = hotels.filter(
        (hotel) =>
          hotel.averageRating !== null &&
          hotel.averageRating >= minimumRating,
      );
    }
    hotels = hotels.filter((hotel) => {
      const price = startingPriceByHotel.get(hotel._id.toString());
      return (
        price !== undefined &&
        (query.minPrice === undefined || price >= query.minPrice) &&
        (query.maxPrice === undefined || price <= query.maxPrice)
      );
    });
    const direction = query.sortOrder === 'desc' ? -1 : 1;
    hotels.sort((left, right) => {
      if (query.sortBy === 'pricePerNight') {
        const leftPrice =
          startingPriceByHotel.get(left._id.toString()) ?? Number.MAX_VALUE;
        const rightPrice =
          startingPriceByHotel.get(right._id.toString()) ?? Number.MAX_VALUE;
        return (leftPrice - rightPrice) * direction;
      }
      const leftRating = left.averageRating;
      const rightRating = right.averageRating;
      if (leftRating === null || rightRating === null) {
        if (leftRating === rightRating) return 0;
        return leftRating === null ? 1 : -1;
      }
      return (leftRating - rightRating) * direction;
    });

    const total = hotels.length;
    const start = (query.page - 1) * query.limit;
    const data = hotels.slice(start, start + query.limit).map((hotel) => ({
      ...hotel.toObject(),
      startingPrice: startingPriceByHotel.get(hotel._id.toString()) ?? null,
    }));

    return {
      data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
    };
  }

  async getHotel(hotelId: string, query?: HotelDetailsQueryDto) {
    this.assertObjectId(hotelId, 'hotelId');
    const hotel = await this.hotelModel
      .findOne({ _id: hotelId, isActive: true })
      .exec();
    if (!hotel) {
      throw new NotFoundException('Hotel not found');
    }

    const hotelDetails = hotel.toObject();
    const reviews = await this.getHotelReviews(hotelId, {
      page: 1,
      limit: 20,
    });
    if (query?.checkIn || query?.checkOut) {
      if (!query.checkIn || !query.checkOut) {
        throw new BadRequestException('Both checkIn and checkOut are required');
      }
      const availableRooms = await this.getAvailableRooms(hotelId, {
        checkIn: query.checkIn,
        checkOut: query.checkOut,
        guests: query.guests ?? 1,
        numberOfRooms: query.numberOfRooms ?? 1,
      });
      return {
        ...hotelDetails,
        rooms: availableRooms,
        reviews: reviews.data,
        reviewsPagination: reviews.pagination,
      };
    }
    const rooms = await this.roomModel
      .find({ hotelId: hotel._id, isActive: true })
      .exec();
    return {
      ...hotelDetails,
      rooms,
      reviews: reviews.data,
      reviewsPagination: reviews.pagination,
    };
  }

  async getHotelReviews(hotelId: string, query: HotelReviewsQueryDto) {
    this.assertObjectId(hotelId, 'hotelId');
    const hotelExists = await this.hotelModel.exists({
      _id: hotelId,
      isActive: true,
    });
    if (!hotelExists) {
      throw new NotFoundException('Hotel not found');
    }

    const filter = { hotelId: new Types.ObjectId(hotelId) };
    const skip = (query.page - 1) * query.limit;
    const [data, total] = await Promise.all([
      this.hotelReviewModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .exec(),
      this.hotelReviewModel.countDocuments(filter).exec(),
    ]);

    return {
      data: await Promise.all(data.map(async (review) => {
        const value = review.toObject();
        const user = await this.usersService.findById(String(value.userId));
        return { ...value, authorName: !user || user.status === 'deleted' ? 'Deleted user' : `${user.firstName} ${user.lastName}` };
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
    };
  }

  async listAssignedHotels(actor: HotelJwtPayload) {
    if (actor.role !== UserRole.HOTEL_MODERATOR && actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('A moderator account is required');
    }
    const filter =
      actor.role === UserRole.ADMIN
        ? {}
        : actor.assignedProviderId ? { _id: new Types.ObjectId(actor.assignedProviderId) } : { moderatorId: new Types.ObjectId(actor.sub) };
    return this.hotelModel.find({ ...filter, isActive: true }).exec();
  }

  async updateHotel(
    hotelId: string,
    dto: UpdateHotelDto,
    actor: HotelJwtPayload,
  ) {
    const hotel = await this.getHotelForActor(hotelId, actor);

    if (dto.moderatorId !== undefined) {
      if (actor.role !== UserRole.ADMIN) {
        throw new ForbiddenException(
          'Only administrators can reassign a hotel',
        );
      }
      const moderator = await this.usersService.findById(dto.moderatorId);
      if (!moderator || moderator.role !== UserRole.HOTEL_MODERATOR) {
        throw new BadRequestException(
          'moderatorId must identify an existing moderator',
        );
      }
      if ((moderator.assignedProviderId && moderator.assignedProviderId !== hotelId) ||
          await this.hotelModel.exists({ _id: { $ne: hotel._id }, moderatorId: moderator._id })) {
        throw new ConflictException('This moderator is assigned to another hotel');
      }
      hotel.moderatorId = new Types.ObjectId(dto.moderatorId);
    }

    if (dto.policy?.cancellationTiers) {
      this.validateCancellationTiers(dto.policy.cancellationTiers);
    }
    const hotelChanges: Partial<UpdateHotelDto> = { ...dto };
    delete hotelChanges.moderatorId;
    hotel.set(hotelChanges);
    return hotel.save();
  }

  async createRoom(
    hotelId: string,
    dto: CreateRoomDto,
    actor: HotelJwtPayload,
  ) {
    const hotel = await this.getHotelForActor(hotelId, actor);
    let room: HydratedDocument<Room>;
    try {
      room = await this.roomModel.create({
        ...dto,
        hotelId: hotel._id,
      });
    } catch (error) {
      this.throwForDuplicateRoomNumber(error);
      throw error;
    }
    try {
      await this.availabilityModel.create({
        roomId: room._id,
        bookablePeriods: [],
        blockedPeriods: [],
      });
    } catch (error) {
      await room.deleteOne();
      throw error;
    }
    return room;
  }

  async updateRoom(
    hotelId: string,
    roomId: string,
    dto: UpdateRoomDto,
    actor: HotelJwtPayload,
  ) {
    const hotel = await this.getHotelForActor(hotelId, actor);
    this.assertObjectId(roomId, 'roomId');
    const room = await this.roomModel
      .findOne({ _id: roomId, hotelId: hotel._id, isActive: true })
      .exec();
    if (!room) {
      throw new NotFoundException('Room not found');
    }
    room.set(dto);
    try {
      return await room.save();
    } catch (error) {
      this.throwForDuplicateRoomNumber(error);
      throw error;
    }
  }

  async deactivateRoom(
    hotelId: string,
    roomId: string,
    actor: HotelJwtPayload,
  ) {
    const hotel = await this.getHotelForActor(hotelId, actor);
    this.assertObjectId(roomId, 'roomId');
    const room = await this.roomModel
      .findOneAndUpdate(
        { _id: roomId, hotelId: hotel._id, isActive: true },
        { $set: { isActive: false } },
        { new: true },
      )
      .exec();
    if (!room) {
      throw new NotFoundException('Room not found');
    }
    return room;
  }

  async getAvailableRooms(
    hotelId: string,
    query: HotelAvailabilityQueryDto,
  ) {
    this.assertObjectId(hotelId, 'hotelId');
    const hotelExists = await this.hotelModel.exists({
      _id: hotelId,
      isActive: true,
    });
    if (!hotelExists) {
      throw new NotFoundException('Hotel not found');
    }

    const period = this.getRequestedPeriod(
      query.checkIn,
      query.checkOut,
      true,
    );
    if (!period) {
      throw new BadRequestException('Both checkIn and checkOut are required');
    }
    const rooms = await this.roomModel
      .find({
        hotelId: new Types.ObjectId(hotelId),
        isActive: true,
      })
      .exec();
    const availability = await this.availabilityModel
      .find({ roomId: { $in: rooms.map((room) => room._id) } })
      .exec();
    const blockedByRoom = new Map(
      availability.map((record) => [
        record.roomId.toString(),
        record,
      ]),
    );
    const availableRooms = rooms.filter((room) => {
      const record = blockedByRoom.get(room._id.toString());
      return (
        record &&
        isWithinBookablePeriod(period, record.bookablePeriods) &&
        !record.blockedPeriods.some((blocked) =>
          isOverlappingPeriod(period, blocked),
        )
      );
    });
    const selectedRooms = [...availableRooms]
      .sort((left, right) => right.capacity - left.capacity)
      .slice(0, query.numberOfRooms);
    if (
      selectedRooms.length < query.numberOfRooms ||
      selectedRooms.reduce((total, room) => total + room.capacity, 0) <
        query.guests
    ) {
      return [];
    }

    const nights =
      (period.endDate.getTime() - period.startDate.getTime()) /
      (24 * 60 * 60 * 1000);
    return availableRooms.map((room) => ({
      ...room.toObject(),
      totalStayPrice: nights * room.pricePerNight,
    }));
  }

  async setRoomBookablePeriods(
    hotelId: string,
    roomId: string,
    dto: SetBookablePeriodsDto,
    actor: HotelJwtPayload,
  ) {
    const room = await this.getRoomForActor(hotelId, roomId, actor);
    const periods = dto.periods.map((period) => {
      const parsed = this.getRequestedPeriod(period.startDate, period.endDate);
      if (!parsed) {
        throw new BadRequestException(
          'Both startDate and endDate are required',
        );
      }
      return parsed;
    });
    if (hasOverlappingPeriods(periods)) {
      throw new ConflictException(
        'Bookable date ranges must not overlap',
      );
    }

    return this.availabilityModel
      .findOneAndUpdate(
        { roomId: room._id },
        { $set: { bookablePeriods: periods } },
        { new: true, upsert: true },
      )
      .exec();
  }

  async blockRoomPeriod(
    hotelId: string,
    roomId: string,
    dto: BlockRoomPeriodDto,
    actor: HotelJwtPayload,
  ) {
    const room = await this.getRoomForActor(hotelId, roomId, actor);
    const period = this.getRequestedPeriod(dto.startDate, dto.endDate);
    if (!period) {
      throw new BadRequestException('Both startDate and endDate are required');
    }
    const availability = await this.availabilityModel
      .findOneAndUpdate(
        {
          roomId: room._id,
          blockedPeriods: {
            $not: {
              $elemMatch: {
                startDate: { $lt: period.endDate },
                endDate: { $gt: period.startDate },
              },
            },
          },
        },
        {
          $push: {
            blockedPeriods: {
              startDate: period.startDate,
              endDate: period.endDate,
              reason: dto.reason,
            },
          },
        },
        { new: true },
      )
      .exec();

    if (!availability) {
      const recordExists = await this.availabilityModel.exists({
        roomId: room._id,
      });
      if (!recordExists) {
        throw new NotFoundException('Room availability record not found');
      }
      throw new ConflictException(
        'The requested dates overlap an existing blocked period',
      );
    }
    return availability;
  }

  async unblockRoomPeriod(
    hotelId: string,
    roomId: string,
    startDate: string,
    endDate: string,
    actor: HotelJwtPayload,
  ) {
    const room = await this.getRoomForActor(hotelId, roomId, actor);
    const period = this.getRequestedPeriod(startDate, endDate);
    if (!period) {
      throw new BadRequestException('Both startDate and endDate are required');
    }
    const availability = await this.availabilityModel
      .findOneAndUpdate(
        {
          roomId: room._id,
          blockedPeriods: {
            $elemMatch: {
              startDate: period.startDate,
              endDate: period.endDate,
            },
          },
        },
        {
          $pull: {
            blockedPeriods: {
              startDate: period.startDate,
              endDate: period.endDate,
            },
          },
        },
        { new: true },
      )
      .exec();

    if (!availability) {
      throw new NotFoundException('Blocked period not found');
    }
    return availability;
  }

  private async getHotelForActor(hotelId: string, actor: HotelJwtPayload) {
    this.assertObjectId(hotelId, 'hotelId');
    const hotel = await this.hotelModel
      .findOne({ _id: hotelId, isActive: true })
      .exec();
    if (!hotel) {
      throw new NotFoundException('Hotel not found');
    }
    if (
      actor.role !== UserRole.ADMIN &&
      (actor.assignedProviderId ? actor.assignedProviderId !== hotelId : hotel.moderatorId?.toString() !== actor.sub)
    ) {
      throw new ForbiddenException('You are not assigned to this hotel');
    }
    return hotel;
  }

  private async getRoomForActor(
    hotelId: string,
    roomId: string,
    actor: HotelJwtPayload,
  ) {
    const hotel = await this.getHotelForActor(hotelId, actor);
    this.assertObjectId(roomId, 'roomId');
    const room = await this.roomModel
      .findOne({ _id: roomId, hotelId: hotel._id, isActive: true })
      .exec();
    if (!room) {
      throw new NotFoundException('Room not found');
    }
    return room;
  }

  private getRequestedPeriod(
    checkIn?: string,
    checkOut?: string,
    requireFutureCheckIn = false,
  ): DatePeriod | undefined {
    if (!checkIn && !checkOut) {
      return undefined;
    }
    if (!checkIn || !checkOut) {
      throw new BadRequestException('Both checkIn and checkOut are required');
    }
    const startDate = new Date(checkIn);
    const endDate = new Date(checkOut);
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      startDate >= endDate
    ) {
      throw new BadRequestException('checkOut must be after checkIn');
    }
    if (requireFutureCheckIn) {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      if (startDate < today) {
        throw new BadRequestException('checkIn cannot be in the past');
      }
    }
    return { startDate, endDate };
  }

  private assertObjectId(value: string, fieldName: string): void {
    if (!Types.ObjectId.isValid(value)) {
      throw new BadRequestException(`${fieldName} must be a valid ID`);
    }
  }

  private validateCancellationTiers(tiers: CancellationTier[]): void {
    const thresholds = tiers.map((tier) => tier.daysBeforeCheckIn);
    if (new Set(thresholds).size !== thresholds.length) {
      throw new BadRequestException(
        'Cancellation tier day thresholds must be unique',
      );
    }
  }

  private throwForDuplicateRoomNumber(error: unknown): void {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 11000
    ) {
      throw new ConflictException(
        'A room with this number or name already exists in the hotel',
      );
    }
  }
}
