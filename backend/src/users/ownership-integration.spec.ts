import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { ItinerariesService } from '../itineraries/itineraries.service';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';

const owner = new Types.ObjectId().toString();
const other = new Types.ObjectId().toString();
const id = new Types.ObjectId().toString();

describe('ACC-11 persistence ownership restrictions', () => {
  it('rejects a private itinerary lookup from a different owner', async () => {
    const model: any = {
      findOne: (query: any) => ({
        exec: async () =>
          String(query.ownerId) === owner ? { _id: id, ownerId: owner } : null,
      }),
    };
    const service = new ItinerariesService(
      model,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(service.findOne(id, owner)).resolves.toEqual({
      _id: id,
      ownerId: owner,
    });
    await expect(service.findOne(id, other)).rejects.toThrow(
      'Itinerary not found',
    );
  });
  for (const [label, Service] of [
    ['flight', FlightBookingsService],
    ['hotel', HotelBookingsService],
  ] as const)
    it(`rejects a different user's ${label} booking`, async () => {
      const model: any = {
        updateMany: async () => ({}),
        find: () => ({
          select: () => ({ lean: () => ({ exec: async () => [] }) }),
        }),
        findOne: (query: any) => ({
          lean: () => ({
            exec: async () =>
              String(query.userId) === owner
                ? { _id: id, userId: owner }
                : null,
          }),
        }),
      };
      const service = new Service(
        model,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      );
      await expect(service.getMine(owner, id)).resolves.toEqual({
        _id: id,
        userId: owner,
      });
      await expect(service.getMine(other, id)).rejects.toThrow();
    });
});

describe('Booking hold expiry', () => {
  for (const [area, Service] of [
    ['flight', FlightBookingsService],
    ['hotel', HotelBookingsService],
  ] as const) {
    it(`releases a ${area} claim in the same transaction that expires the booking`, async () => {
      const bookingId = new Types.ObjectId(id);
      const transaction = {
        withTransaction: async (work: () => Promise<unknown>) => work(),
        endSession: jest.fn(async () => undefined),
      };
      const lookup = (value: unknown) => ({
        select: () => ({ lean: () => ({ exec: async () => value }) }),
      });
      const findOneAndUpdate = jest.fn(() => lookup({ _id: bookingId }));
      const bookings = {
        find: jest.fn(() => lookup([{ _id: bookingId }])),
        findOneAndUpdate,
      };
      const claims = { deleteMany: jest.fn(async () => undefined) };
      const connection = { startSession: async () => transaction };
      const service =
        area === 'flight'
          ? new FlightBookingsService(
              bookings as never,
              claims as never,
              connection as never,
              {} as never,
            )
          : new HotelBookingsService(
              bookings as never,
              claims as never,
              {} as never,
              connection as never,
              {} as never,
            );

      const expired = await service.expireHolds(owner);
      expect(expired).toEqual(
        area === 'flight'
          ? { expiredBookingIds: [id] }
          : { expiredReservationIds: [id] },
      );
      expect(bookings.find).toHaveBeenCalledWith(
        expect.objectContaining({ userId: new Types.ObjectId(owner) }),
      );
      expect(findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ _id: bookingId, status: 'pending_payment' }),
        { $set: { status: 'expired', holdExpiresAt: null } },
        { new: true, session: transaction },
      );
      expect(claims.deleteMany).toHaveBeenCalledWith(
        { bookingId },
        { session: transaction },
      );
      expect(transaction.endSession).toHaveBeenCalledTimes(1);
    });
  }
});
