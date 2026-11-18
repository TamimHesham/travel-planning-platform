import { jest } from '@jest/globals';
import { Connection, Model, Types } from 'mongoose';
import { Availability } from '../hotels/schemas/availability.schema';
import {
  HotelBooking,
  HotelRoomNightClaim,
} from './schemas/hotel-booking.schema';
import { HotelBookingsService } from './hotel-bookings.service';

function queryResult<T>(value: T) {
  const query = {
    distinct: jest.fn(),
    lean: jest.fn(),
    exec: jest.fn().mockResolvedValue(value),
  };
  query.distinct.mockReturnValue(query);
  query.lean.mockReturnValue(query);
  return query;
}

describe('HotelBookingsService hotel availability integration', () => {
  const roomId = new Types.ObjectId();
  const hotelId = new Types.ObjectId();

  function createService(availability: Availability) {
    const room = { _id: roomId, hotelId, isActive: true };
    const connection = {
      collection: jest.fn((name: string) => {
        if (name === 'rooms') {
          return { findOne: jest.fn().mockResolvedValue(room) };
        }
        return { findOne: jest.fn().mockResolvedValue(null) };
      }),
    };
    const availabilityModel = {
      findOne: jest.fn().mockReturnValue(queryResult(availability)),
    };
    const claimModel = {
      find: jest.fn().mockReturnValue(queryResult([])),
    };

    return {
      service: new HotelBookingsService(
        {} as Model<HotelBooking>,
        claimModel as unknown as Model<HotelRoomNightClaim>,
        availabilityModel as unknown as Model<Availability>,
        connection as unknown as Connection,
      ),
      availabilityModel,
      claimModel,
    };
  }

  it('rejects stays outside the hotel moderator’s bookable periods', async () => {
    const { service } = createService({
      roomId,
      bookablePeriods: [
        {
          startDate: new Date('2026-12-01T00:00:00.000Z'),
          endDate: new Date('2026-12-05T00:00:00.000Z'),
        },
      ],
      blockedPeriods: [],
    } as Availability);

    const result = await service.availability(
      roomId.toString(),
      '2026-12-10',
      '2026-12-12',
    );

    expect(result).toMatchObject({
      available: false,
      blocked: true,
    });
  });

  it('rejects stays overlapping a moderator-defined blocked period', async () => {
    const { service } = createService({
      roomId,
      bookablePeriods: [
        {
          startDate: new Date('2026-12-01T00:00:00.000Z'),
          endDate: new Date('2026-12-31T00:00:00.000Z'),
        },
      ],
      blockedPeriods: [
        {
          startDate: new Date('2026-12-11T00:00:00.000Z'),
          endDate: new Date('2026-12-13T00:00:00.000Z'),
          reason: 'Maintenance',
        },
      ],
    } as Availability);

    const result = await service.availability(
      roomId.toString(),
      '2026-12-10',
      '2026-12-12',
    );

    expect(result).toMatchObject({
      available: false,
      blocked: true,
    });
  });
});
