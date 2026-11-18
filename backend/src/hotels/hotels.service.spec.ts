import { jest } from '@jest/globals';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { UsersService } from '../users/users.service';
import { UserRole } from '../users/schemas/user.schema';
import { HotelAvailabilityQueryDto, SearchHotelsDto } from './dto/search-hotels.dto';
import { Availability } from './schemas/availability.schema';
import { Hotel } from './schemas/hotel.schema';
import { HotelReview } from './schemas/hotel-review.schema';
import { Room } from './schemas/room.schema';
import {
  getCheapestQualifyingRoomPrice,
  getRefundPercentage,
  hasOverlappingPeriods,
  isOverlappingPeriod,
  isWithinBookablePeriod,
} from './availability.utils';
import { HotelsService } from './hotels.service';

function queryResult<T>(value: T) {
  const query = {
    select: jest.fn(),
    sort: jest.fn(),
    skip: jest.fn(),
    limit: jest.fn(),
    exec: jest.fn().mockResolvedValue(value),
  };
  query.select.mockReturnValue(query);
  query.sort.mockReturnValue(query);
  query.skip.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  return query;
}

describe('HotelsService', () => {
  const hotelId = new Types.ObjectId();
  const roomId1 = new Types.ObjectId();
  const roomId2 = new Types.ObjectId();
  const moderatorId = new Types.ObjectId();
  const otherModeratorId = new Types.ObjectId();

  let hotelModel: {
    find: jest.Mock;
    findOne: jest.Mock;
    exists: jest.Mock;
  };
  let roomModel: {
    find: jest.Mock;
    findOne: jest.Mock;
  };
  let hotelReviewModel: {
    find: jest.Mock;
    countDocuments: jest.Mock;
  };
  let availabilityModel: {
    find: jest.Mock;
    findOneAndUpdate: jest.Mock;
    exists: jest.Mock;
  };
  let hotelsService: HotelsService;

  beforeEach(() => {
    hotelModel = {
      find: jest.fn(),
      findOne: jest.fn(),
      exists: jest.fn(),
    };
    roomModel = {
      find: jest.fn(),
      findOne: jest.fn(),
    };
    hotelReviewModel = {
      find: jest.fn(),
      countDocuments: jest.fn(),
    };
    availabilityModel = {
      find: jest.fn(),
      findOneAndUpdate: jest.fn(),
      exists: jest.fn(),
    };
    hotelsService = new HotelsService(
      hotelModel as unknown as Model<Hotel>,
      roomModel as unknown as Model<Room>,
      hotelReviewModel as unknown as Model<HotelReview>,
      availabilityModel as unknown as Model<Availability>,
      { findById: jest.fn().mockResolvedValue({ firstName: 'Test', lastName: 'Traveler', status: 'active' }) } as unknown as UsersService,
    );
  });

  describe('searchHotels', () => {
    it('filters by location, qualifying rooms, price and average rating', async () => {
      const rooms = [
        { _id: roomId1, hotelId, pricePerNight: 145, capacity: 3 },
        { _id: roomId2, hotelId, pricePerNight: 160, capacity: 2 },
      ];
      const hotel = {
        _id: hotelId,
        name: 'Cairo Garden Hotel',
        averageRating: 4.5,
        ratingCount: 6,
        toObject: () => ({ _id: hotelId, name: 'Cairo Garden Hotel' }),
      };
      const unratedHotel = {
        _id: new Types.ObjectId(),
        averageRating: null,
        ratingCount: 0,
      };
      roomModel.find.mockReturnValue(queryResult(rooms));
      hotelModel.find.mockReturnValue(queryResult([hotel, unratedHotel]));
      availabilityModel.find.mockReturnValue(
        queryResult(
          rooms.map((room) => ({
            roomId: room._id,
            bookablePeriods: [
              {
                startDate: new Date('2026-12-01T00:00:00.000Z'),
                endDate: new Date('2026-12-31T00:00:00.000Z'),
              },
            ],
            blockedPeriods: [],
          })),
        ),
      );

      const result = await hotelsService.searchHotels({
        city: 'Cairo',
        country: 'Egypt',
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
        guests: 5,
        numberOfRooms: 2,
        minPrice: 145,
        maxPrice: 145,
        minAverageRating: 4,
        sortBy: 'pricePerNight',
        sortOrder: 'asc',
        page: 1,
        limit: 1,
      } as SearchHotelsDto);

      expect(roomModel.find).toHaveBeenCalledWith({ isActive: true });
      expect(hotelModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          isActive: true,
          city: { $regex: 'Cairo', $options: 'i' },
          country: { $regex: 'Egypt', $options: 'i' },
          _id: { $in: [hotelId] },
        }),
      );
      expect(result).toEqual({
        data: [
          {
            _id: hotelId,
            name: 'Cairo Garden Hotel',
            startingPrice: 145,
          },
        ],
        pagination: { page: 1, limit: 1, total: 1, pages: 1 },
      });
    });

    it('requires enough rooms with combined occupancy for all guests', async () => {
      roomModel.find.mockReturnValue(
        queryResult([
          { _id: roomId1, hotelId, pricePerNight: 100, capacity: 2 },
          { _id: roomId2, hotelId, pricePerNight: 100, capacity: 2 },
        ]),
      );
      availabilityModel.find.mockReturnValue(
        queryResult(
          [roomId1, roomId2].map((roomId) => ({
            roomId,
            bookablePeriods: [
              {
                startDate: new Date('2026-12-01T00:00:00.000Z'),
                endDate: new Date('2026-12-31T00:00:00.000Z'),
              },
            ],
            blockedPeriods: [],
          })),
        ),
      );
      hotelModel.find.mockReturnValue(queryResult([]));

      const result = await hotelsService.searchHotels({
        city: 'Cairo',
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
        guests: 5,
        numberOfRooms: 2,
        page: 1,
        limit: 20,
      } as SearchHotelsDto);

      expect(hotelModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ _id: { $in: [] } }),
      );
      expect(result.data).toEqual([]);
    });

    it('excludes rooms outside their bookable dates or inside a blocked period', async () => {
      const rooms = [
        { _id: roomId1, hotelId, pricePerNight: 100, capacity: 2 },
        { _id: roomId2, hotelId, pricePerNight: 120, capacity: 2 },
      ];
      roomModel.find.mockReturnValue(queryResult(rooms));
      availabilityModel.find.mockReturnValue(
        queryResult([
          {
            roomId: roomId1,
            bookablePeriods: [
              {
                startDate: new Date('2026-12-01T00:00:00.000Z'),
                endDate: new Date('2026-12-31T00:00:00.000Z'),
              },
            ],
            blockedPeriods: [
              {
                startDate: new Date('2026-12-10T00:00:00.000Z'),
                endDate: new Date('2026-12-15T00:00:00.000Z'),
              },
            ],
          },
          {
            roomId: roomId2,
            bookablePeriods: [
              {
                startDate: new Date('2026-12-01T00:00:00.000Z'),
                endDate: new Date('2026-12-11T00:00:00.000Z'),
              },
            ],
            blockedPeriods: [],
          },
        ]),
      );
      hotelModel.find.mockReturnValue(queryResult([]));

      await hotelsService.searchHotels({
        city: 'Cairo',
        checkIn: '2026-12-12',
        checkOut: '2026-12-14',
        page: 1,
        limit: 20,
      } as SearchHotelsDto);

      expect(hotelModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ _id: { $in: [] } }),
      );
    });

    it('rejects a check-in date in the past', async () => {
      await expect(
        hotelsService.searchHotels({
          checkIn: '2020-01-01',
          checkOut: '2020-01-03',
          guests: 1,
          numberOfRooms: 1,
          page: 1,
          limit: 20,
        } as SearchHotelsDto),
      ).rejects.toThrow('checkIn cannot be in the past');
    });
  });

  describe('getAvailableRooms', () => {
    it('returns bookable rooms with total stay prices', async () => {
      const room = {
        _id: roomId1,
        capacity: 2,
        pricePerNight: 125,
        toObject: () => ({ _id: roomId1, pricePerNight: 125 }),
      };
      hotelModel.exists.mockResolvedValue({ _id: hotelId });
      roomModel.find.mockReturnValue(queryResult([room]));
      availabilityModel.find.mockReturnValue(
        queryResult([
          {
            roomId: roomId1,
            bookablePeriods: [
              {
                startDate: new Date('2026-12-01T00:00:00.000Z'),
                endDate: new Date('2026-12-31T00:00:00.000Z'),
              },
            ],
            blockedPeriods: [],
          },
        ]),
      );

      const available = await hotelsService.getAvailableRooms(
        hotelId.toString(),
        {
          checkIn: '2026-12-12',
          checkOut: '2026-12-14',
          guests: 2,
          numberOfRooms: 1,
        } as HotelAvailabilityQueryDto,
      );

      expect(available).toEqual([
        { _id: roomId1, pricePerNight: 125, totalStayPrice: 250 },
      ]);
    });

    describe('getHotelReviews', () => {
      it('returns paginated reviews newest first', async () => {
        const review = { userId: moderatorId, rating: 5, review: 'Great stay' };
        const reviews = [{ toObject: () => review }];
        hotelModel.exists.mockResolvedValue({ _id: hotelId });
        hotelReviewModel.find.mockReturnValue(queryResult(reviews));
        hotelReviewModel.countDocuments.mockReturnValue(queryResult(21));

        const result = await hotelsService.getHotelReviews(
          hotelId.toString(),
          { page: 2, limit: 20 },
        );

        expect(hotelReviewModel.find).toHaveBeenCalledWith({ hotelId });
        expect(hotelReviewModel.find.mock.results[0].value.sort).toHaveBeenCalledWith({
          createdAt: -1,
        });
        expect(hotelReviewModel.find.mock.results[0].value.skip).toHaveBeenCalledWith(20);
        expect(result).toEqual({
          data: [{ ...review, authorName: 'Test Traveler' }],
          pagination: { page: 2, limit: 20, total: 21, pages: 2 },
        });
      });
    });

    it('excludes rooms that are not bookable for the full stay', async () => {
      hotelModel.exists.mockResolvedValue({ _id: hotelId });
      roomModel.find.mockReturnValue(
        queryResult([{ _id: roomId1, capacity: 2, pricePerNight: 100 }]),
      );
      availabilityModel.find.mockReturnValue(
        queryResult([
          {
            roomId: roomId1,
            bookablePeriods: [],
            blockedPeriods: [],
          },
        ]),
      );

      const available = await hotelsService.getAvailableRooms(
        hotelId.toString(),
        {
          checkIn: '2026-12-12',
          checkOut: '2026-12-14',
          guests: 1,
          numberOfRooms: 1,
        } as HotelAvailabilityQueryDto,
      );

      expect(available).toEqual([]);
    });
  });

  describe('setRoomBookablePeriods', () => {
    it('rejects overlapping bookable date ranges', async () => {
      hotelModel.findOne.mockReturnValue(
        queryResult({ _id: hotelId, moderatorId }),
      );
      roomModel.findOne.mockReturnValue(queryResult({ _id: roomId1, hotelId }));

      await expect(
        hotelsService.setRoomBookablePeriods(
          hotelId.toString(),
          roomId1.toString(),
          {
            periods: [
              { startDate: '2026-12-01', endDate: '2026-12-15' },
              { startDate: '2026-12-14', endDate: '2026-12-20' },
            ],
          },
          { sub: moderatorId.toString(), role: UserRole.HOTEL_MODERATOR },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(availabilityModel.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe('blockRoomPeriod', () => {
    it('rejects a blocked date range that overlaps an existing one', async () => {
      hotelModel.findOne.mockReturnValue(
        queryResult({ _id: hotelId, moderatorId }),
      );
      roomModel.findOne.mockReturnValue(queryResult({ _id: roomId1, hotelId }));
      availabilityModel.findOneAndUpdate.mockReturnValue(queryResult(null));
      availabilityModel.exists.mockResolvedValue({ roomId: roomId1 });

      await expect(
        hotelsService.blockRoomPeriod(
          hotelId.toString(),
          roomId1.toString(),
          {
            startDate: '2026-12-12',
            endDate: '2026-12-16',
            reason: 'Maintenance',
          },
          { sub: moderatorId.toString(), role: UserRole.HOTEL_MODERATOR },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('updateHotel', () => {
    it('prevents a moderator from editing a hotel assigned to another moderator', async () => {
      const save = jest.fn();
      const hotel = {
        _id: hotelId,
        moderatorId: otherModeratorId,
        set: jest.fn(),
        save,
      };
      hotelModel.findOne.mockReturnValue(queryResult(hotel));

      await expect(
        hotelsService.updateHotel(
          hotelId.toString(),
          { name: 'Changed name' } as never,
          { sub: moderatorId.toString(), role: UserRole.HOTEL_MODERATOR },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(save).not.toHaveBeenCalled();
    });
  });
});

describe('hotel availability and cancellation rules', () => {
  const date = (value: string) => new Date(`2026-12-${value}T00:00:00.000Z`);

  it('uses inclusive check-in and exclusive check-out dates', () => {
    const blocked = { startDate: date('10'), endDate: date('15') };
    expect(
      isOverlappingPeriod(
        { startDate: date('07'), endDate: date('10') },
        blocked,
      ),
    ).toBe(false);
    expect(
      isOverlappingPeriod(
        { startDate: date('15'), endDate: date('18') },
        blocked,
      ),
    ).toBe(false);
    expect(
      isOverlappingPeriod(
        { startDate: date('14'), endDate: date('18') },
        blocked,
      ),
    ).toBe(true);
  });

  it('rejects a requested stay spanning a gap between bookable periods', () => {
    expect(
      isWithinBookablePeriod(
        { startDate: date('10'), endDate: date('15') },
        [{ startDate: date('01'), endDate: date('20') }],
      ),
    ).toBe(true);
    expect(
      isWithinBookablePeriod(
        { startDate: date('19'), endDate: date('22') },
        [{ startDate: date('01'), endDate: date('20') }],
      ),
    ).toBe(false);
  });

  it('can span adjacent bookable periods without a gap', () => {
    expect(
      isWithinBookablePeriod(
        { startDate: date('10'), endDate: date('20') },
        [
          { startDate: date('01'), endDate: date('15') },
          { startDate: date('15'), endDate: date('25') },
        ],
      ),
    ).toBe(true);
  });

  it('finds the cheapest room that can belong to a qualifying room selection', () => {
    expect(
      getCheapestQualifyingRoomPrice(
        [
          { capacity: 1, pricePerNight: 10 },
          { capacity: 2, pricePerNight: 200 },
          { capacity: 2, pricePerNight: 200 },
        ],
        2,
        3,
      ),
    ).toBe(10);
    expect(
      getCheapestQualifyingRoomPrice(
        [{ capacity: 2, pricePerNight: 100 }],
        1,
        3,
      ),
    ).toBeUndefined();
  });

  it('selects the highest applicable cancellation threshold, defaulting to zero', () => {
    const tiers = [
      { daysBeforeCheckIn: 0, refundPercentage: 0 },
      { daysBeforeCheckIn: 7, refundPercentage: 50 },
      { daysBeforeCheckIn: 30, refundPercentage: 100 },
    ];
    expect(getRefundPercentage(tiers, 14)).toBe(50);
    expect(getRefundPercentage(tiers, 30)).toBe(100);
    expect(getRefundPercentage(tiers, 3)).toBe(0);
  });

  it('detects overlapping bookable periods', () => {
    expect(
      hasOverlappingPeriods([
        { startDate: date('01'), endDate: date('12') },
        { startDate: date('11'), endDate: date('20') },
      ]),
    ).toBe(true);
    expect(
      hasOverlappingPeriods([
        { startDate: date('01'), endDate: date('12') },
        { startDate: date('12'), endDate: date('20') },
      ]),
    ).toBe(false);
  });
});
