import type { ClientSession, Connection, Model } from 'mongoose';
import { Types } from 'mongoose';
import { NotificationsService } from '../notifications/notifications.service';
import {
  FlightBooking,
  FlightPassengerType,
  FlightSeatClaim,
} from './schemas/flight-booking.schema';
import { FlightBookingsService } from './flight-bookings.service';

describe('FlightBookingsService cancellation policy snapshots', () => {
  const previousCurrency = process.env.PLATFORM_CURRENCY;

  beforeAll(() => {
    process.env.PLATFORM_CURRENCY = 'EGP';
  });

  afterAll(() => {
    if (previousCurrency === undefined) delete process.env.PLATFORM_CURRENCY;
    else process.env.PLATFORM_CURRENCY = previousCurrency;
  });

  it('snapshots tiers from the saved airline cancellation policy in the booking transaction', async () => {
    const airlineId = new Types.ObjectId();
    const flightId = new Types.ObjectId();
    const userId = new Types.ObjectId();
    const policyTiers = [
      { daysBeforeDeparture: 30, refundPercentage: 100 },
      { daysBeforeDeparture: 0, refundPercentage: 0 },
    ];
    const savedPolicy = { airlineId, tiers: policyTiers };
    const flight = {
      _id: flightId,
      airlineId,
      flightNumber: 'TP100',
      status: 'scheduled',
      departureAtUtc: new Date('2027-01-10T10:00:00.000Z'),
      arrivalAtUtc: new Date('2027-01-10T12:00:00.000Z'),
      cabins: [
        {
          category: 'economy',
          totalSeats: 1,
          price: 200,
          currency: 'EGP',
          freeBaggageAllowanceKg: 23,
          freeBaggageAllowanceBags: 1,
          extraBaggagePrice: 0,
          maxExtraBagsPerPassenger: 0,
        },
      ],
    };

    const session = {
      withTransaction: jest.fn(async (callback: () => Promise<void>) => callback()),
      endSession: jest.fn().mockResolvedValue(undefined),
    };
    const claimsQuery = {
      session: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };
    const collections = {
      users: { updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }) },
      flights: {
        findOne: jest.fn().mockResolvedValue(flight),
        updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
      },
      airlines: {
        findOne: jest.fn().mockResolvedValue({ _id: airlineId, isActive: true }),
        updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
      },
      airlinecancellationpolicies: {
        findOne: jest.fn().mockResolvedValue(savedPolicy),
      },
    };
    const connection = {
      startSession: jest.fn().mockResolvedValue(session),
      collection: jest.fn((name: keyof typeof collections) => collections[name]),
    };
    let savedBooking: Record<string, any> | undefined;
    class BookingModel {
      constructor(value: Record<string, any>) {
        Object.assign(this, value);
      }

      async save() {
        savedBooking = this as unknown as Record<string, any>;
      }

      toObject() {
        return { ...(this as unknown as Record<string, any>) };
      }
    }
    const claimModel = {
      find: jest.fn().mockReturnValue(claimsQuery),
      deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
      insertMany: jest.fn().mockResolvedValue([]),
    };
    const service = new FlightBookingsService(
      BookingModel as unknown as Model<FlightBooking>,
      claimModel as unknown as Model<FlightSeatClaim>,
      connection as unknown as Connection,
      { create: jest.fn() } as unknown as NotificationsService,
    );

    const booking = await service.createHold(userId.toString(), {
      segments: [{ flightId: flightId.toString(), cabinCategory: 'economy' }],
      passengers: [
        {
          firstName: 'Test',
          lastName: 'Traveler',
          nationality: 'EG',
          passportNumber: 'TEST12345',
          dateOfBirth: '1990-01-01',
          passengerType: FlightPassengerType.ADULT,
          extraBags: 0,
          extraBaggageWeightsKg: [],
        },
      ],
    });

    expect(collections.airlinecancellationpolicies.findOne).toHaveBeenCalledWith(
      { airlineId },
      { session },
    );
    if (!booking) throw new Error('Expected createHold to return a booking');
    expect(booking.segments[0].cancellationPolicySnapshot).toEqual({
      tiers: policyTiers,
    });
    expect(savedBooking?.segments[0].cancellationPolicySnapshot).toEqual({
      tiers: policyTiers,
    });
  });
});
