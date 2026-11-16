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
    const service = new ItinerariesService(model, {} as any);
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
        findOne: (query: any) => ({
          lean: () => ({
            exec: async () =>
              String(query.userId) === owner
                ? { _id: id, userId: owner }
                : null,
          }),
        }),
      };
      const service = new Service(model, {} as any, {} as any);
      await expect(service.getMine(owner, id)).resolves.toEqual({
        _id: id,
        userId: owner,
      });
      await expect(service.getMine(other, id)).rejects.toThrow();
    });
});
