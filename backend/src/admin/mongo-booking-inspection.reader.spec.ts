import { Types } from 'mongoose';
import { jest } from '@jest/globals';
import { MongoBookingInspectionReader } from './mongo-booking-inspection.reader';
import { BookingInspectionService } from './booking-inspection.service';
import { InspectionBookingType } from './dto/booking-inspection.dto';
import type { BookingInspectionReadRequest } from './booking-inspection.reader';

const airline1 = new Types.ObjectId().toString();
const airline2 = new Types.ObjectId().toString();
const flight1 = new Types.ObjectId().toString();
const flight2 = new Types.ObjectId().toString();
function setup() {
  const aggregate = jest.fn<any>();
  const flightModel = { collection: { name: 'flightbookings' }, aggregate };
  const hotelModel = { collection: { name: 'hotelbookings' }, aggregate };
  const reader = new MongoBookingInspectionReader(
    flightModel as never,
    hotelModel as never,
    { collection: { name: 'users' } } as never,
    { collection: { name: 'airlines' } } as never,
    { collection: { name: 'hotels' } } as never,
  );
  const reply = (items: unknown[], total = items.length) =>
    aggregate.mockReturnValue({
      exec: async () => [{ items, count: [{ total }] }],
    });
  return { aggregate, reader, reply };
}
const request: BookingInspectionReadRequest = {
  offset: 10,
  limit: 10,
  sort: [
    ['startDate', 'desc'],
    ['type', 'asc'],
    ['id', 'asc'],
  ],
};

describe('Integrated Mongo inspection reader contract', () => {
  it('feeds ordered multi-airline segments through the real projection validator', async () => {
    const { aggregate, reader, reply } = setup();
    reply([
      {
        id: new Types.ObjectId().toString(),
        type: 'flight',
        reference: null,
        userId: new Types.ObjectId().toString(),
        userName: 'Traveler',
        providers: [
          { id: airline2, name: 'Return airline' },
          { id: airline1, name: 'Outbound airline' },
        ],
        segments: [
          {
            flightId: flight1,
            providerId: airline1,
            startDate: '2027-07-24T10:00:00.000Z',
            endDate: '2027-07-24T12:00:00.000Z',
          },
          {
            flightId: flight2,
            providerId: airline2,
            startDate: '2027-07-28T10:00:00.000Z',
            endDate: '2027-07-28T12:00:00.000Z',
          },
        ],
        startDate: '2027-07-24T10:00:00.000Z',
        endDate: '2027-07-28T12:00:00.000Z',
        amount: 350,
        currency: 'USD',
        status: 'confirmed',
        passwordHash: 'must-not-leak',
      },
    ]);
    const result = await new BookingInspectionService(reader).listBookings({
      status: 'Confirmed',
    });
    expect(result.items[0].providers.map((provider) => provider.id)).toEqual([
      airline1,
      airline2,
    ]);
    expect(
      result.items[0].segments?.map((segment) => segment.provider.id),
    ).toEqual([airline1, airline2]);
    expect(result.items[0].provider).toEqual(result.items[0].providers[0]);
    expect(JSON.stringify(result)).not.toContain('must-not-leak');
    const pipeline = aggregate.mock.calls[0][0];
    expect(pipeline[0].$match.status).toBe('confirmed');
    expect(Object.keys(pipeline[1].$project.segments.$map.in).sort()).toEqual([
      'endDate',
      'flightId',
      'providerId',
      'startDate',
    ]);
    const lookups = pipeline
      .at(-1)
      .$facet.items.filter((stage: any) => stage.$lookup);
    expect(
      lookups.slice(1).map((stage: any) => stage.$lookup.localField),
    ).toEqual(['providerIds', 'providerIds']);
  });

  it('globally unions and paginates before provider/account lookups', async () => {
    const { aggregate, reader, reply } = setup();
    reply([], 25);
    expect(await reader.readPage(request)).toEqual({ items: [], total: 25 });
    const pipeline = aggregate.mock.calls[0][0];
    expect(pipeline[2].$unionWith.coll).toBe('hotelbookings');
    const facet = pipeline.at(-1).$facet;
    expect(facet.count).toEqual([{ $count: 'total' }]);
    expect(facet.items.slice(0, 3)).toEqual([
      { $sort: { startAt: -1, type: 1, id: 1 } },
      { $skip: 10 },
      { $limit: 10 },
    ]);
    expect(facet.items[3]).toHaveProperty('$lookup');
  });

  it('restricts a provider flight page and its segment projection to the selected flight', async () => {
    const { aggregate, reader, reply } = setup();
    reply([]);
    await reader.readPage({
      ...request,
      type: InspectionBookingType.FLIGHT,
      providerId: airline2,
      flightId: flight2,
      from: '2027-07-28',
      to: '2027-07-28',
    });
    const pipeline = aggregate.mock.calls[0][0];
    expect(pipeline.some((stage: any) => stage.$unionWith)).toBe(false);
    const match = pipeline[0].$match;
    expect(String(match['segments.airlineId'])).toBe(airline2);
    expect(String(match['segments.flightId'])).toBe(flight2);
    expect(match.segments.$elemMatch.departureAtUtc).toEqual({
      $gte: new Date('2027-07-28T00:00:00Z'),
      $lt: new Date('2027-07-29T00:00:00Z'),
    });
    const input = pipeline[1].$project.segments.$map.input;
    expect(input).toHaveLength(1);
    expect(String(input[0].$arrayElemAt[0].$filter.cond.$eq[1])).toBe(flight2);
  });

  it('keeps hotels single-provider and omits flight segments', async () => {
    const { aggregate, reader, reply } = setup();
    reply([
      {
        id: 'booking',
        type: 'hotel',
        reference: null,
        userId: 'traveler',
        userName: 'Traveler',
        providers: [{ id: 'hotel', name: 'Hotel' }],
        startDate: '2027-07-24',
        endDate: '2027-07-26',
        amount: 240,
        currency: 'USD',
        status: 'confirmed',
      },
    ]);
    const result = await new BookingInspectionService(reader).listBookings({
      type: 'hotel',
    });
    expect(result.items[0].providers).toEqual([{ id: 'hotel', name: 'Hotel' }]);
    expect(result.items[0]).not.toHaveProperty('segments');
    const projection = aggregate.mock.calls[0][0][1].$project;
    expect(projection.segments).toBe('$$REMOVE');
    expect(projection.providerIds).toEqual(['$hotelId']);
  });
});
