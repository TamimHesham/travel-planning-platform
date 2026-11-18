import { Types } from 'mongoose';
import { jest } from '@jest/globals';
import { FlightsService } from './flights.service';
import { SearchFlightsDto, TripType } from './dto/search-flights.dto';
import { FlightStatus } from './schemas/flight.schema';

function query<T>(value: T) {
  const result = {
    select: jest.fn(() => result),
    lean: jest.fn(() => result),
    sort: jest.fn(() => result),
    exec: jest.fn<() => Promise<T>>().mockResolvedValue(value),
  };
  return result;
}

describe('FlightsService Task 2 search acceptance', () => {
  const departureAirport = {
    _id: new Types.ObjectId(),
    iataCode: 'CAI',
    timeZone: 'Africa/Cairo',
  };
  const arrivalAirport = {
    _id: new Types.ObjectId(),
    iataCode: 'LHR',
    timeZone: 'Europe/London',
  };
  const airlineId = new Types.ObjectId();
  const flightId = new Types.ObjectId();
  const departureAtUtc = new Date(Date.now() + 86_400_000);
  const arrivalAtUtc = new Date(departureAtUtc.getTime() + 4 * 3_600_000);

  let service: FlightsService;
  let flightModel: { find: jest.Mock };
  let flightBookingsService: { availability: jest.Mock };

  beforeEach(() => {
    const airlineQuery = query([
      {
        _id: airlineId,
        name: 'Test Air',
        code: 'TA',
        baggagePolicy: { extraBaggagePrice: 30, maxExtraBagsPerPassenger: 2 },
      },
    ]);
    flightModel = {
      find: jest.fn(() => query([
        {
          _id: flightId,
          airlineId,
          flightNumber: 'TA100',
          departureAirportId: departureAirport._id,
          arrivalAirportId: arrivalAirport._id,
          departureAtUtc,
          arrivalAtUtc,
          departureLocalDate: departureAtUtc.toISOString().slice(0, 10),
          status: FlightStatus.SCHEDULED,
          cabins: [
            {
              category: 'economy',
              totalSeats: 3,
              price: 250,
              currency: 'EGP',
              freeBaggageAllowanceKg: 23,
              freeBaggageAllowanceBags: 1,
              extraBaggagePrice: 15,
              maxExtraBagsPerPassenger: 1,
            },
          ],
        },
      ])),
    };
    flightBookingsService = {
      availability: jest.fn<() => Promise<{ available: number }>>()
        .mockResolvedValue({ available: 2 }),
    };
    service = new FlightsService(
      { find: jest.fn(() => airlineQuery) } as never,
      flightModel as never,
      {} as never,
      {} as never,
      {
        findAirportByIataCode: jest.fn(async (code: string) =>
          code.toUpperCase() === 'CAI' ? departureAirport : arrivalAirport,
        ),
      } as never,
      flightBookingsService as never,
      {} as never,
      {} as never,
      { get: jest.fn(() => 'EGP') } as never,
    );
  });

  it('uses authoritative availability and does not count infants as seats', async () => {
    const result = await service.search({
      departureAirportCode: 'CAI',
      arrivalAirportCode: 'LHR',
      departureDate: departureAtUtc.toISOString().slice(0, 10),
      tripType: TripType.ONE_WAY,
      adults: 1,
      children: 1,
      infants: 1,
      sortBy: 'departure' as SearchFlightsDto['sortBy'],
      sortOrder: 'asc' as SearchFlightsDto['sortOrder'],
    });

    expect(flightBookingsService.availability).toHaveBeenCalledWith(
      flightId.toString(),
      'economy',
    );
    expect(result).toHaveLength(1);
    expect((result as Array<{ cabins: Array<Record<string, unknown>> }>)[0].cabins[0])
      .toMatchObject({
        availableSeats: 2,
        extraBaggagePrice: 30,
        maxExtraBagsPerPassenger: 2,
      });
  });

  it('omits a flight when active holds and bookings leave too few seats', async () => {
    flightBookingsService.availability.mockResolvedValue({ available: 1 });
    const result = await service.search({
      departureAirportCode: 'CAI',
      arrivalAirportCode: 'LHR',
      departureDate: departureAtUtc.toISOString().slice(0, 10),
      tripType: TripType.ONE_WAY,
      adults: 2,
      children: 0,
      infants: 0,
    });
    expect(result).toEqual([]);
  });

  it('rejects a minimum fare higher than the maximum fare', async () => {
    await expect(service.search({
      departureAirportCode: 'CAI',
      arrivalAirportCode: 'LHR',
      departureDate: departureAtUtc.toISOString().slice(0, 10),
      tripType: TripType.ONE_WAY,
      adults: 1,
      children: 0,
      infants: 0,
      minPrice: 500,
      maxPrice: 300,
    })).rejects.toThrow('Minimum price cannot be greater than maximum price');
    expect(flightModel.find).not.toHaveBeenCalled();
  });
});
