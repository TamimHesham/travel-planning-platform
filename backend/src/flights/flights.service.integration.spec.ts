import { platformCurrency } from '../common/platform-currency';
import { ConflictException } from '@nestjs/common';
import { Types } from 'mongoose';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AirlinesService } from '../airlines/airlines.service';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { FlightsService } from './flights.service';
import { TripType } from './dto/search-flights.dto';
import { FlightStatus } from './schemas/flight.schema';

function queryResult<T>(value: T) {
  const query = {
    select: jest.fn(() => query),
    sort: jest.fn(() => query),
    lean: jest.fn(() => query),
    exec: jest.fn().mockResolvedValue(value),
  };
  return query;
}

function makeService(overrides: {
  flightModel?: Record<string, jest.Mock>;
  airlineModel?: Record<string, jest.Mock>;
  airportModel?: Record<string, jest.Mock>;
  bookings?: Partial<FlightBookingsService>;
  notifications?: Partial<NotificationsService>;
  referenceData?: Partial<ReferenceDataService>;
} = {}) {
  const flightModel = overrides.flightModel ?? {};
  const airlineModel = overrides.airlineModel ?? {};
  const airportModel = overrides.airportModel ?? {};
  const airlinesService = { findCancellationPolicy: jest.fn() };
  const referenceData = overrides.referenceData ?? {
    findAirportByIataCode: jest.fn(),
  };
  const bookings = overrides.bookings ?? {
    availability: jest.fn(),
    listForFlight: jest.fn(),
    exportPassengerCsv: jest.fn(),
    handleFlightCancellation: jest.fn(),
    handleFlightScheduleChange: jest.fn(),
  };
  const notifications = overrides.notifications ?? { create: jest.fn() };

  return {
    service: new FlightsService(
      airlineModel as never,
      flightModel as never,
      airportModel as never,
      airlinesService as unknown as AirlinesService,
      referenceData as unknown as ReferenceDataService,
      bookings as unknown as FlightBookingsService,
      notifications as unknown as NotificationsService,
    ),
    bookings,
    notifications,
    referenceData,
    airlinesService,
  };
}

describe('FlightsService Task 4 integration', () => {
  it('uses booked seats and active holds in search and does not count infants as seats', async () => {
    const fromId = new Types.ObjectId();
    const toId = new Types.ObjectId();
    const airlineId = new Types.ObjectId();
    const flightId = new Types.ObjectId();
    const departureAirport = {
      _id: fromId,
      iataCode: 'AAA',
      timeZone: 'UTC',
    };
    const arrivalAirport = {
      _id: toId,
      iataCode: 'BBB',
      timeZone: 'UTC',
    };
    const matchingFlight = {
      _id: flightId,
      airlineId,
      flightNumber: 'TP100',
      departureAtUtc: new Date('2027-01-10T10:00:00Z'),
      arrivalAtUtc: new Date('2027-01-10T12:00:00Z'),
      cabins: [
        { category: 'economy', totalSeats: 20, price: 100, currency: platformCurrency() },
        { category: 'business', totalSeats: 5, price: 300, currency: platformCurrency() },
      ],
    };
    const bookings = {
      availability: jest.fn(async (_id: string, category: string) =>
        category === 'economy'
          ? { flightId: String(flightId), cabinCategory: category, capacity: 20, booked: 7, held: 11, available: 2 }
          : { flightId: String(flightId), cabinCategory: category, capacity: 5, booked: 4, held: 0, available: 1 },
      ),
    };
    const referenceData = {
      findAirportByIataCode: jest.fn(async (code: string) =>
        code === 'AAA' ? departureAirport : arrivalAirport,
      ),
    };
    const { service } = makeService({
      airlineModel: {
        find: jest.fn(() => queryResult([{ _id: airlineId, name: 'Airline', code: 'TP' }])),
      },
      flightModel: {
        find: jest.fn(() => queryResult([matchingFlight])),
      },
      bookings,
      referenceData,
    });

    const result = await service.search({
      departureAirportCode: 'AAA',
      arrivalAirportCode: 'BBB',
      departureDate: '2027-01-10',
      tripType: TripType.ONE_WAY,
      adults: 1,
      children: 1,
      infants: 1,
    });

    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(1);
    const [flight] = result as Array<{ cabins: Array<Record<string, unknown>> }>;
    expect(flight.cabins).toHaveLength(1);
    expect(flight.cabins[0]).toMatchObject({
      category: 'economy',
      bookedSeats: 7,
      heldSeats: 11,
      availableSeats: 2,
    });
    expect(bookings.availability).toHaveBeenCalledTimes(2);
  });

  it('rejects a capacity reduction below booked seats plus active holds', async () => {
    const bookings = {
      availability: jest.fn().mockResolvedValue({
        capacity: 10,
        booked: 3,
        held: 2,
        available: 5,
      }),
    };
    const { service } = makeService({ bookings });
    const flight = {
      cabins: [{ category: 'economy', totalSeats: 10 }],
      save: jest.fn(),
    };
    jest.spyOn(service as never, 'findOwnedFlight' as never).mockResolvedValue(flight as never);

    await expect(
      service.updateCabin(
        new Types.ObjectId().toString(),
        'economy',
        new Types.ObjectId().toString(),
        { totalSeats: 4 } as never,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(flight.save).not.toHaveBeenCalled();
  });

  it('cancels provider bookings and sends the returned traveler notifications', async () => {
    const session = {};
    const bookings = {
      handleFlightCancellation: jest.fn(async (_id, cancelFlight, notifyAffected) => {
        await cancelFlight(session);
        await notifyAffected({
          notifications: [
            { userId: 'user-1', bookingId: 'booking-1', bookingReference: 'FL-1', status: 'cancelled', reason: 'flight_cancelled' },
            { userId: 'user-2', bookingId: 'booking-2', bookingReference: 'FL-2', status: 'expired', reason: 'flight_cancelled' },
          ],
        }, session);
      }),
    };
    const notifications = { create: jest.fn().mockResolvedValue({}) };
    const flightModel = { updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }) };
    const { service } = makeService({ bookings, notifications, flightModel });
    const flight = {
      _id: new Types.ObjectId(),
      flightNumber: 'TP100',
      status: FlightStatus.SCHEDULED,
      save: jest.fn(async () => flight),
    };
    jest.spyOn(service as never, 'findOwnedFlight' as never).mockResolvedValue(flight as never);

    const result = await service.cancel(
      flight._id.toString(),
      new Types.ObjectId().toString(),
    );

    expect(result).toBe(flight);
    expect(bookings.handleFlightCancellation).toHaveBeenCalledWith(flight._id.toString(), expect.any(Function), expect.any(Function));
    expect(notifications.create.mock.calls.every((call) => call[5] === session)).toBe(true);
    expect(notifications.create).toHaveBeenCalledTimes(2);
    expect(notifications.create.mock.calls.map((call) => call[1])).toEqual([
      'BOOKING_CANCELLED',
      'BOOKING_EXPIRED',
    ]);
  });

  it('scopes moderator reports to the supplied airline id', async () => {
    const airlineId = new Types.ObjectId();
    const flightId = new Types.ObjectId();
    const flightModel = {
      find: jest.fn(() => queryResult([{ _id: flightId, flightNumber: 'TP100', status: 'scheduled' }])),
    };
    const bookings = {
      listForFlight: jest.fn().mockResolvedValue({ bookings: [], availabilityByCabin: [], pagination: {} }),
    };
    const { service } = makeService({ flightModel, bookings });

    const result = await service.getBookingReport(airlineId.toString());

    expect(flightModel.find).toHaveBeenCalledWith({ airlineId });
    expect(bookings.listForFlight).toHaveBeenCalledWith(flightId.toString());
    expect(result.flights).toHaveLength(1);
  });
});
