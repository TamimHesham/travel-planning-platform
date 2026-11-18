import { ConflictException } from '@nestjs/common';
import { Types } from 'mongoose';
import { jest } from '@jest/globals';
import { FlightBookingsService } from './flight-bookings.service';

describe('Flight booking snapshot integration with Task 2 policies', () => {
  const flightId = new Types.ObjectId();
  const airlineId = new Types.ObjectId();
  const departureAtUtc = new Date(Date.now() + 86_400_000);
  const arrivalAtUtc = new Date(departureAtUtc.getTime() + 3_600_000);

  function createService(currency = 'EGP') {
    const flight = {
      _id: flightId,
      airlineId,
      status: 'scheduled',
      flightNumber: 'TA100',
      departureAtUtc,
      arrivalAtUtc,
      cabins: [{
        category: 'economy',
        totalSeats: 100,
        price: 200,
        currency,
        freeBaggageAllowanceKg: 23,
        freeBaggageAllowanceBags: 1,
        extraBaggagePrice: 10,
        maxExtraBagsPerPassenger: 1,
      }],
    };
    const airline = {
      _id: airlineId,
      isActive: true,
      baggagePolicy: {
        extraBaggagePrice: 25,
        maxExtraBagsPerPassenger: 3,
      },
    };
    const policies = {
      tiers: [{ daysBeforeDeparture: 30, refundPercentage: 75 }],
    };
    const collections: Record<string, { findOne: jest.Mock; updateOne: jest.Mock }> = {
      flights: {
        findOne: jest.fn(async () => flight),
        updateOne: jest.fn(async () => ({ matchedCount: 1 })),
      },
      airlines: {
        findOne: jest.fn(async () => airline),
        updateOne: jest.fn(async () => ({ matchedCount: 1 })),
      },
      airlinecancellationpolicies: {
        findOne: jest.fn(async () => policies),
        updateOne: jest.fn(async () => ({ matchedCount: 1 })),
      },
    };
    const connection = {
      collection: jest.fn((name: string) => collections[name]),
    };
    const service = new FlightBookingsService(
      {} as never,
      {} as never,
      connection as never,
      { get: jest.fn(() => 'EGP') } as never,
    );
    return { service, collections };
  }

  it('snapshots airline baggage and cancellation policies when building a segment', async () => {
    const { service } = createService();
    const segment = await (service as never as {
      makeSegment: (id: string, category: string, session: object) => Promise<{
        snapshot: { baggageSnapshot: Record<string, unknown>; cancellationPolicySnapshot: unknown };
      }>;
    }).makeSegment(flightId.toString(), 'economy', {});

    expect(segment.snapshot.baggageSnapshot).toMatchObject({
      freeBaggageAllowanceBags: 1,
      freeBaggageAllowanceKg: 23,
      extraBaggagePrice: 25,
      maxExtraBagsPerPassenger: 3,
    });
    expect(segment.snapshot.cancellationPolicySnapshot).toMatchObject({
      tiers: [{ daysBeforeDeparture: 30, refundPercentage: 75 }],
    });
  });

  it('rejects a cabin price currency different from the platform currency', async () => {
    const { service } = createService('USD');
    await expect(
      (service as never as {
        makeSegment: (id: string, category: string, session: object) => Promise<unknown>;
      }).makeSegment(flightId.toString(), 'economy', {}),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
