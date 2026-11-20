import { validateStoredImage } from '../common/image-upload';
import { platformCurrency, requirePlatformCurrency } from '../common/platform-currency';
import type { ContentViewer } from '../blog/auth-bridge';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { HydratedDocument, Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { existsSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import {
  HotelBooking,
  HotelBookingStatus,
  HotelRoomNightClaim,
} from '../hotel-bookings/schemas/hotel-booking.schema';
import { UsersService } from '../users/users.service';
import { UserRole } from '../users/schemas/user.schema';
import { BlockRoomPeriodDto } from './dto/block-room-period.dto';
import { CreateHotelReviewDto } from './dto/create-hotel-review.dto';
import { CreateHotelDto } from './dto/create-hotel.dto';
import { CreateRoomDto } from './dto/create-room.dto';
import { HotelReviewsQueryDto } from './dto/hotel-reviews-query.dto';
import { HotelRoomStatusQueryDto } from './dto/hotel-room-status-query.dto';
import {
  HotelDetailsQueryDto,
  HotelAvailabilityQueryDto,
  SearchHotelsDto,
} from './dto/search-hotels.dto';
import { SetBookablePeriodsDto } from './dto/set-bookable-periods.dto';
import { UpdateHotelDto } from './dto/update-hotel.dto';
import { UpdateHotelReviewDto } from './dto/update-hotel-review.dto';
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
import {
  HOTEL_PHOTO_UPLOAD_DIR,
  MAX_HOTEL_PHOTOS,
} from './hotel-photo-upload.config';

const DAY_MS = 24 * 60 * 60 * 1000;

function escapedRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function utcDay(value: Date): Date {
  return new Date(
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
  );
}

type HotelRoomNightReservation = {
  roomId: Types.ObjectId;
  night: Date;
  bookingId: Types.ObjectId;
  bookingReference: string;
  status: HotelBookingStatus;
};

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
    @InjectModel(HotelRoomNightClaim.name)
    private readonly roomNightClaimModel: Model<HotelRoomNightClaim>,
    @InjectModel(HotelBooking.name)
    private readonly hotelBookingModel: Model<HotelBooking>,
    private readonly usersService: UsersService,
    private readonly hotelBookingsService: HotelBookingsService,
    private readonly referenceData: ReferenceDataService,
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
    if (dto.photos?.length) throw new BadRequestException('Upload photos after creating the hotel');
    const location = await this.resolveLocation(dto.city, dto.country);
    return this.hotelModel.create({
      ...dto,
      ...location,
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
      .find({ isActive: true, currency: platformCurrency() })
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
    const claims = await this.getRoomNightClaims(
      availableRooms.map((room) => room._id),
      period,
    );
    const reservedRoomIds = new Set(
      claims.map((claim) => claim.roomId.toString()),
    );
    const freeRooms = availableRooms.filter(
      (room) => !reservedRoomIds.has(room._id.toString()),
    );
    const roomsByHotel = new Map<string, typeof rooms>();
    for (const room of freeRooms) {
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
    const start = (query.page - 1) * 10;
    const data = hotels.slice(start, start + 10).map((hotel) => ({
      ...hotel.toObject(),
      startingPrice: startingPriceByHotel.get(hotel._id.toString()) ?? null,
    }));

    return {
      data,
      pagination: {
        page: query.page,
        limit: 10,
        total,
        pages: Math.ceil(total / 10),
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
      limit: 10,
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
        page: query.page,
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
      rooms: this.roomPage(rooms, query?.page),
      reviews: reviews.data,
      reviewsPagination: reviews.pagination,
    };
  }

  async getHotelReviews(hotelId: string, query: HotelReviewsQueryDto, viewer?: ContentViewer) {
    this.assertObjectId(hotelId, 'hotelId');
    const hotelExists = await this.hotelModel.exists({
      _id: hotelId,
      isActive: true,
    });
    if (!hotelExists) {
      throw new NotFoundException('Hotel not found');
    }

    const visible = { isHidden: { $ne: true } };
    const filter = {
      hotelId: new Types.ObjectId(hotelId),
      ...(viewer?.role === UserRole.ADMIN ? {} : viewer
        ? { $or: [visible, { userId: new Types.ObjectId(viewer.userId) }] }
        : visible),
    };
    const skip = (query.page - 1) * 10;
    const [data, total] = await Promise.all([
      this.hotelReviewModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(10)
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
        limit: 10,
        total,
        pages: Math.ceil(total / 10),
      },
    };
  }

  async createHotelReview(
    hotelId: string,
    dto: CreateHotelReviewDto,
    userId: string,
    role: string,
  ) {
    this.assertReviewAuthor(role);
    this.assertObjectId(hotelId, 'hotelId');
    this.assertObjectId(dto.reservationId, 'reservationId');
    if (!(await this.hotelModel.exists({ _id: hotelId }))) {
      throw new NotFoundException('Hotel not found');
    }

    const reservation = await this.hotelBookingsService.canReview(
      userId,
      dto.reservationId,
    );
    if (reservation.hotelId.toString() !== hotelId) {
      throw new ForbiddenException(
        'The completed reservation does not belong to this hotel',
      );
    }

    let review: HydratedDocument<HotelReview>;
    try {
      review = await this.hotelReviewModel.create({
        hotelId: new Types.ObjectId(hotelId),
        userId: new Types.ObjectId(userId),
        reservationId: new Types.ObjectId(dto.reservationId),
        rating: dto.rating,
        review: dto.review,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException(
          'A review already exists for this reservation',
        );
      }
      throw error;
    }

    await this.updateHotelRating(hotelId);
    return review;
  }

  async updateHotelReview(
    hotelId: string,
    reviewId: string,
    dto: UpdateHotelReviewDto,
    userId: string,
    role: string,
  ) {
    this.assertReviewAuthor(role);
    this.assertObjectId(hotelId, 'hotelId');
    this.assertObjectId(reviewId, 'reviewId');
    const review = await this.hotelReviewModel
      .findOne({ _id: reviewId, hotelId, userId })
      .exec();
    if (!review) {
      throw new NotFoundException('Review not found');
    }

    review.set(dto);
    await review.save();
    await this.updateHotelRating(hotelId);
    return review;
  }

  async deleteHotelReview(
    hotelId: string,
    reviewId: string,
    userId: string,
    role: string,
  ) {
    this.assertReviewAuthor(role);
    this.assertObjectId(hotelId, 'hotelId');
    this.assertObjectId(reviewId, 'reviewId');
    const review = await this.hotelReviewModel
      .findOne({ _id: reviewId, hotelId, userId })
      .exec();
    if (!review) {
      throw new NotFoundException('Review not found');
    }

    await review.deleteOne();
    await this.updateHotelRating(hotelId);
    return { deleted: true };
  }

  async listAssignedHotels(actor: HotelJwtPayload, page = 1) {
    if (!Number.isSafeInteger(page) || page < 1) throw new BadRequestException('Invalid page');
    if (actor.role !== UserRole.HOTEL_MODERATOR && actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException('A moderator account is required');
    }
    const filter =
      actor.role === UserRole.ADMIN
        ? {}
        : actor.assignedProviderId ? { _id: new Types.ObjectId(actor.assignedProviderId) } : { moderatorId: new Types.ObjectId(actor.sub) };
    return this.hotelModel.find({ ...filter, isActive: true })
      .sort({ _id: 1 }).skip((page - 1) * 10).limit(10).exec();
  }

  async addHotelPhotos(
    hotelId: string,
    files: Express.Multer.File[],
    actor: HotelJwtPayload,
  ) {
    if (!files.length) {
      throw new BadRequestException('Upload at least one hotel photo');
    }

    try {
      const hotel = await this.getHotelForActor(hotelId, actor);
      for (const file of files) await validateStoredImage(file);
      const photos = [
        ...(hotel.photos ?? []),
        ...files.map((file) => `/api/hotels/media/${file.filename}`),
      ];
      if (photos.length > MAX_HOTEL_PHOTOS) {
        throw new ConflictException(
          `A hotel may have no more than ${MAX_HOTEL_PHOTOS} photos`,
        );
      }

      hotel.photos = photos;
      await hotel.save();
      return { photos: hotel.photos };
    } catch (error) {
      await Promise.all(files.map((file) => unlink(file.path)));
      throw error;
    }
  }

  async getHotelPhotoPath(filename: string): Promise<string> {
    const safeFilename = basename(filename);
    if (
      safeFilename !== filename ||
      !/^[0-9a-f-]+\.(jpg|png)$/i.test(safeFilename)
    ) {
      throw new NotFoundException('Hotel photo not found');
    }
    const path = join(HOTEL_PHOTO_UPLOAD_DIR, safeFilename);
    if (!existsSync(path)) {
      throw new NotFoundException('Hotel photo not found');
    }
    return path;
  }

  async getRoomStatus(
    hotelId: string,
    query: HotelRoomStatusQueryDto,
    actor: HotelJwtPayload,
  ) {
    const hotel = await this.getHotelForActor(hotelId, actor);
    const period = this.getRequestedPeriod(query.checkIn, query.checkOut);
    if (!period) {
      throw new BadRequestException('Both checkIn and checkOut are required');
    }
    const allRooms = await this.roomModel.find({ hotelId: hotel._id }).exec();
    const rooms = this.roomPage(allRooms, query.page);
    const roomIds = rooms.map((room) => room._id);
    const [availability, claims] = await Promise.all([
      this.availabilityModel.find({ roomId: { $in: roomIds } }).exec(),
      this.getRoomNightClaims(roomIds, period, true),
    ]);
    const availabilityByRoom = new Map(
      availability.map((record) => [record.roomId.toString(), record]),
    );
    const claimsByRoom = new Map<string, HotelRoomNightReservation[]>();
    for (const claim of claims) {
      const key = claim.roomId.toString();
      const roomClaims = claimsByRoom.get(key) ?? [];
      roomClaims.push(claim);
      claimsByRoom.set(key, roomClaims);
    }

    return {
      hotelId,
      checkIn: period.startDate,
      checkOut: period.endDate,
      pagination: { page: query.page ?? 1, pageSize: 10, total: allRooms.length },
      rooms: rooms.map((room) => {
        const record = availabilityByRoom.get(room._id.toString());
        const roomClaims = claimsByRoom.get(room._id.toString()) ?? [];
        const bookingReferences = [
          ...new Set(roomClaims.map((claim) => claim.bookingReference)),
        ];
        const blocked =
          room.isActive === false ||
          !record ||
          !isWithinBookablePeriod(period, record.bookablePeriods) ||
          record.blockedPeriods.some((blockedPeriod) =>
            isOverlappingPeriod(period, blockedPeriod),
          );
        return {
          roomId: room._id,
          roomNumber: room.roomNumber,
          status: bookingReferences.length
            ? 'booked'
            : blocked
              ? 'blocked'
              : 'available',
          ...(bookingReferences.length ? { bookingReferences } : {}),
        };
      }),
    };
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
    if (dto.photos?.some((photo) => !(hotel.photos ?? []).includes(photo))) {
      throw new BadRequestException('Use the hotel photo upload endpoint to attach new photos');
    }
    if (dto.city !== undefined || dto.country !== undefined) {
      Object.assign(hotelChanges, await this.resolveLocation(dto.city ?? hotel.city, dto.country ?? hotel.country));
    }
    hotel.set(hotelChanges);
    return hotel.save();
  }

  private async resolveLocation(cityValue: string, countryValue: string) {
    const country = await this.referenceData.resolveCountry(countryValue);
    const city = await this.referenceData.resolveCity(cityValue, [country.code]);
    return { city: city.name, country: country.name };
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
        currency: requirePlatformCurrency(dto.currency),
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
    if (dto.currency !== undefined) requirePlatformCurrency(dto.currency);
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
    return this.editRoomInventory(hotelId, actor, async (session, hotel) => {
      this.assertObjectId(roomId, 'roomId');
      const activeReservations = await this.getRoomNightClaims(
        [new Types.ObjectId(roomId)],
        this.getFuturePeriod(),
        false,
        session,
      );
      if (activeReservations.length) {
        throw new ConflictException(
          'A room with a pending or confirmed reservation cannot be deactivated',
        );
      }
      const room = await this.roomModel
        .findOneAndUpdate(
          { _id: roomId, hotelId: hotel._id, isActive: true },
          { $set: { isActive: false } },
          { new: true, session },
        )
        .exec();
      if (!room) {
        throw new NotFoundException('Room not found');
      }
      return room;
    });
  }

  async deleteUnusedRoom(hotelId: string, roomId: string, actor: HotelJwtPayload) {
    this.assertObjectId(roomId, 'roomId');
    const id = new Types.ObjectId(roomId);

    return this.editRoomInventory(hotelId, actor, async (session, hotel) => {
      if (await this.hotelBookingModel.exists({
        hotelId: hotel._id,
        $or: [{ roomIds: id }, { 'roomAllocations.roomId': id }],
      }).session(session)) {
        throw new ConflictException('A room with reservation history cannot be deleted');
      }
      const room = await this.roomModel.findOneAndDelete({ _id: id, hotelId: hotel._id }, { session });
      if (!room) throw new NotFoundException('Room not found');
      await this.availabilityModel.deleteOne({ roomId: id }, { session });
      return { deleted: true };
    });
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
        currency: platformCurrency(),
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
    const claims = await this.getRoomNightClaims(
      availableRooms.map((room) => room._id),
      period,
    );
    const reservedRoomIds = new Set(
      claims.map((claim) => claim.roomId.toString()),
    );
    const freeRooms = availableRooms.filter(
      (room) => !reservedRoomIds.has(room._id.toString()),
    );
    const selectedRooms = [...freeRooms]
      .sort((left, right) => right.capacity - left.capacity)
      .slice(0, query.numberOfRooms);
    if (
      selectedRooms.length < query.numberOfRooms ||
      selectedRooms.reduce((total, room) => total + room.capacity, 0) <
        query.guests
    ) {
      return [];
    }

    const nights = (period.endDate.getTime() - period.startDate.getTime()) / DAY_MS;
    return this.roomPage(freeRooms, query.page).map((room) => ({
      ...room.toObject(),
      totalStayPrice: nights * room.pricePerNight,
    }));
  }

  private roomPage<T extends { roomNumber: string }>(rooms: T[], page = 1): T[] {
    const start = (page - 1) * 10;
    return [...rooms].sort((left, right) => left.roomNumber.localeCompare(right.roomNumber))
      .slice(start, start + 10);
  }

  async setRoomBookablePeriods(
    hotelId: string,
    roomId: string,
    dto: SetBookablePeriodsDto,
    actor: HotelJwtPayload,
  ) {
    return this.editRoomInventory(hotelId, actor, async (session) => {
      const room = await this.getRoomForActor(hotelId, roomId, actor, session);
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
      const activeReservations = await this.getRoomNightClaims(
        [room._id],
        this.getFuturePeriod(),
        false,
        session,
      );
      if (
        activeReservations.some((claim) => {
          const night = utcDay(claim.night);
          return !isWithinBookablePeriod(
            {
              startDate: night,
              endDate: new Date(night.getTime() + DAY_MS),
            },
            periods,
          );
        })
      ) {
        throw new ConflictException(
          'Bookable periods cannot be removed for pending or confirmed reservations',
        );
      }

      return this.availabilityModel
        .findOneAndUpdate(
          { roomId: room._id },
          { $set: { bookablePeriods: periods } },
          { new: true, upsert: true, session },
        )
        .exec();
    });
  }

  async blockRoomPeriod(
    hotelId: string,
    roomId: string,
    dto: BlockRoomPeriodDto,
    actor: HotelJwtPayload,
  ) {
    return this.editRoomInventory(hotelId, actor, async (session) => {
      const room = await this.getRoomForActor(hotelId, roomId, actor, session);
      const period = this.getRequestedPeriod(dto.startDate, dto.endDate);
      if (!period) {
        throw new BadRequestException('Both startDate and endDate are required');
      }
      const activeReservations = await this.getRoomNightClaims(
        [room._id],
        period,
        false,
        session,
      );
      if (activeReservations.length) {
        throw new ConflictException(
          'A room cannot be blocked during a pending or confirmed reservation',
        );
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
          { new: true, session },
        )
        .exec();

      if (!availability) {
        const recordExists = await this.availabilityModel.exists({
          roomId: room._id,
        }).session(session);
        if (!recordExists) {
          throw new NotFoundException('Room availability record not found');
        }
        throw new ConflictException(
          'The requested dates overlap an existing blocked period',
        );
      }
      return availability;
    });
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

  private editRoomInventory<T>(
    hotelId: string,
    actor: HotelJwtPayload,
    edit: (session: ClientSession, hotel: HydratedDocument<Hotel>) => Promise<T>,
  ) {
    return this.hotelModel.db.transaction(async (session) => {
      const hotel = await this.getHotelForActor(hotelId, actor, session);
      // Reservation creation writes the same hotel record in its transaction.
      await this.hotelModel.collection.updateOne(
        { _id: hotel._id },
        { $inc: { bookingFence: 1 } },
        { session },
      );
      return edit(session, hotel);
    });
  }

  private async getHotelForActor(hotelId: string, actor: HotelJwtPayload, session?: ClientSession) {
    this.assertObjectId(hotelId, 'hotelId');
    const hotel = await this.hotelModel
      .findOne({ _id: hotelId, isActive: true })
      .session(session ?? null)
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
    session?: ClientSession,
  ) {
    const hotel = await this.getHotelForActor(hotelId, actor, session);
    this.assertObjectId(roomId, 'roomId');
    const room = await this.roomModel
      .findOne({ _id: roomId, hotelId: hotel._id, isActive: true })
      .session(session ?? null)
      .exec();
    if (!room) {
      throw new NotFoundException('Room not found');
    }
    return room;
  }

  private async getRoomNightClaims(
    roomIds: Types.ObjectId[],
    period: DatePeriod,
    includeCompleted = false,
    session?: ClientSession,
  ): Promise<HotelRoomNightReservation[]> {
    if (!roomIds.length) {
      return [];
    }

    const now = new Date();
    const claims = await this.roomNightClaimModel
      .find({
        roomId: { $in: roomIds },
        night: { $gte: period.startDate, $lt: period.endDate },
        $or: [
          { state: 'booked' },
          { state: 'held', holdExpiresAt: { $gt: now } },
        ],
      })
      .select('roomId night bookingId')
      .session(session ?? null)
      .lean()
      .exec();
    if (!claims.length) {
      return [];
    }

    const allowedStatuses = [
      HotelBookingStatus.PENDING_PAYMENT,
      HotelBookingStatus.CONFIRMED,
      ...(includeCompleted ? [HotelBookingStatus.COMPLETED] : []),
    ];
    const bookings = await this.hotelBookingModel
      .find({
        _id: { $in: claims.map((claim) => claim.bookingId) },
        status: { $in: allowedStatuses },
        $or: [
          {
            status: {
              $in: includeCompleted
                ? [
                    HotelBookingStatus.CONFIRMED,
                    HotelBookingStatus.COMPLETED,
                  ]
                : [HotelBookingStatus.CONFIRMED],
            },
          },
          {
            status: HotelBookingStatus.PENDING_PAYMENT,
            holdExpiresAt: { $gt: now },
          },
        ],
      })
      .select('_id bookingReference status')
      .session(session ?? null)
      .lean()
      .exec();
    const bookingsById = new Map(
      bookings.map((booking) => [booking._id.toString(), booking]),
    );

    return claims.flatMap((claim) => {
      const booking = bookingsById.get(claim.bookingId.toString());
      return booking
        ? [
            {
              roomId: claim.roomId,
              night: claim.night,
              bookingId: claim.bookingId,
              bookingReference: booking.bookingReference,
              status: booking.status,
            },
          ]
        : [];
    });
  }

  private async updateHotelRating(hotelId: string): Promise<void> {
    const [summary] = await this.hotelReviewModel
      .aggregate([
        { $match: { hotelId: new Types.ObjectId(hotelId), isHidden: { $ne: true } } },
        {
          $group: {
            _id: null,
            averageRating: { $avg: '$rating' },
            ratingCount: { $sum: 1 },
          },
        },
      ])
      .exec();
    await this.hotelModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(hotelId) },
        {
          $set: {
            averageRating: summary?.averageRating ?? null,
            ratingCount: summary?.ratingCount ?? 0,
          },
        },
        { new: true },
      )
      .exec();
  }

  private assertReviewAuthor(role: string): void {
    if (role !== UserRole.TRAVELER) {
      throw new ForbiddenException('Only registered travelers can manage reviews');
    }
  }

  private getFuturePeriod(): DatePeriod {
    return {
      startDate: utcDay(new Date()),
      endDate: new Date('9999-12-31T00:00:00.000Z'),
    };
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
    const parsedStartDate = new Date(checkIn);
    const parsedEndDate = new Date(checkOut);
    if (
      Number.isNaN(parsedStartDate.getTime()) ||
      Number.isNaN(parsedEndDate.getTime())
    ) {
      throw new BadRequestException('checkOut must be after checkIn');
    }
    const startDate = utcDay(parsedStartDate);
    const endDate = utcDay(parsedEndDate);
    if (startDate >= endDate) {
      throw new BadRequestException('checkOut must be after checkIn');
    }
    if (requireFutureCheckIn) {
      const today = utcDay(new Date());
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
