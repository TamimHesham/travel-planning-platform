import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import {
  Airline,
  AirlineDocument,
} from '../airlines/schemas/airline.schema';
import { AirlinesService } from '../airlines/airlines.service';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import {
  Airport,
  AirportDocument,
} from '../reference-data/schemas/airport.schema';
import {
  ReferenceDataService,
} from '../reference-data/reference-data.service';
import {
  CreateFlightDto,
} from './dto/create-flight.dto';
import {
  CreateCabinInventoryDto,
  UpdateCabinInventoryDto,
} from './dto/cabin-inventory.dto';
import { UpdateFlightDto } from './dto/update-flight.dto';
import {
  SearchFlightsDto,
  SearchSortBy,
  SortOrder,
  TripType,
} from './dto/search-flights.dto';
import {
  CabinCategory,
  Flight,
  FlightDocument,
  FlightStatus,
} from './schemas/flight.schema';

type FlightSearchResponse = {
  tripType: TripType;
  outbound: object[];
  inbound?: object[];
};

@Injectable()
export class FlightsService {
  constructor(
    @InjectModel(Airline.name)
    private readonly airlineModel: Model<AirlineDocument>,
    @InjectModel(Flight.name)
    private readonly flightModel: Model<FlightDocument>,
    @InjectModel(Airport.name)
    private readonly airportModel: Model<AirportDocument>,
    private readonly airlinesService: AirlinesService,
    private readonly referenceDataService: ReferenceDataService,
    private readonly flightBookingsService: FlightBookingsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(
    airlineId: string,
    createFlightDto: CreateFlightDto,
  ) {
    if (!Types.ObjectId.isValid(airlineId)) {
      throw new BadRequestException('Invalid airline ID');
    }

    const airline = await this.airlineModel
      .findById(airlineId)
      .exec();

    if (!airline) {
      throw new NotFoundException('Airline not found');
    }

    const departureAirport =
      await this.referenceDataService.findAirportByIataCode(
        createFlightDto.departureAirportCode,
      );
    const arrivalAirport =
      await this.referenceDataService.findAirportByIataCode(
        createFlightDto.arrivalAirportCode,
      );

    if (!departureAirport) {
      throw new NotFoundException(
        'Departure airport not found',
      );
    }

    if (!arrivalAirport) {
      throw new NotFoundException(
        'Arrival airport not found',
      );
    }

    if (
      departureAirport._id.toString() ===
      arrivalAirport._id.toString()
    ) {
      throw new BadRequestException(
        'Departure and arrival airports must be different',
      );
    }

    const departureAtUtc = this.convertLocalDateTimeToUtc(
      createFlightDto.departureLocalDateTime,
      departureAirport.timeZone,
    );
    const arrivalAtUtc = this.convertLocalDateTimeToUtc(
      createFlightDto.arrivalLocalDateTime,
      arrivalAirport.timeZone,
    );

    if (departureAtUtc <= new Date()) {
      throw new BadRequestException(
        'Departure must be in the future',
      );
    }

    if (arrivalAtUtc <= departureAtUtc) {
      throw new BadRequestException(
        'Arrival must be after departure',
      );
    }

    const flightNumber = createFlightDto.flightNumber
      .trim()
      .toUpperCase();
    const departureLocalDate =
      createFlightDto.departureLocalDateTime.slice(0, 10);

    try {
      return await this.flightModel.create({
        airlineId: airline._id,
        flightNumber,
        departureAirportId: departureAirport._id,
        arrivalAirportId: arrivalAirport._id,
        departureAtUtc,
        arrivalAtUtc,
        departureLocalDate,
        status: FlightStatus.SCHEDULED,
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException(
          'Flight number already exists for this airline and departure date',
        );
      }

      throw error;
    }
  }

  async search(
    searchDto: SearchFlightsDto,
  ): Promise<object[] | FlightSearchResponse> {
    if (
      searchDto.adults < 1 ||
      searchDto.infants > searchDto.adults
    ) {
      throw new BadRequestException(
        'Search requires at least one adult and infants cannot exceed adults',
      );
    }

    if (
      searchDto.tripType === TripType.ROUND_TRIP &&
      !searchDto.returnDate
    ) {
      throw new BadRequestException(
        'Return date is required for round-trip search',
      );
    }

    if (
      searchDto.tripType === TripType.ONE_WAY &&
      searchDto.returnDate
    ) {
      throw new BadRequestException(
        'Return date is only allowed for round-trip search',
      );
    }

    if (
      searchDto.returnDate &&
      searchDto.returnDate.slice(0, 10) <=
        searchDto.departureDate.slice(0, 10)
    ) {
      throw new BadRequestException(
        'Return date must be after departure date',
      );
    }

    if (
      searchDto.minPrice !== undefined &&
      searchDto.maxPrice !== undefined &&
      searchDto.minPrice > searchDto.maxPrice
    ) {
      throw new BadRequestException(
        'Minimum price cannot be greater than maximum price',
      );
    }

    const passengerCount = searchDto.adults + searchDto.children;
    const departureAirport =
      await this.referenceDataService.findAirportByIataCode(
        searchDto.departureAirportCode,
      );
    const arrivalAirport =
      await this.referenceDataService.findAirportByIataCode(
        searchDto.arrivalAirportCode,
      );

    if (!departureAirport) {
      throw new NotFoundException('Departure airport not found');
    }

    if (!arrivalAirport) {
      throw new NotFoundException('Arrival airport not found');
    }

    if (
      departureAirport._id.toString() ===
      arrivalAirport._id.toString()
    ) {
      throw new BadRequestException(
        'Departure and arrival airports must be different',
      );
    }

    const departureLocalDate = searchDto.departureDate.slice(0, 10);
    const airlines = await this.airlineModel
      .find({ isActive: { $ne: false } })
      .select('_id name code')
      .lean()
      .exec();
    const airlineById = new Map(
      airlines.map((airline) => [airline._id.toString(), airline]),
    );

    const flights = await this.flightModel
      .find({
        departureAirportId: departureAirport._id,
        arrivalAirportId: arrivalAirport._id,
        departureLocalDate,
        status: FlightStatus.SCHEDULED,
      })
      .sort({ departureAtUtc: 1 })
      .lean()
      .exec();

    const outbound = (await Promise.all(flights.map(async (flight) => {
        const airline = airlineById.get(flight.airlineId.toString());
        const matchingCabins = flight.cabins.filter(
          (cabin) =>
            (!searchDto.cabin || cabin.category === searchDto.cabin) &&
            (searchDto.minPrice === undefined ||
              cabin.price >= searchDto.minPrice) &&
            (searchDto.maxPrice === undefined ||
              cabin.price <= searchDto.maxPrice),
        );

        const cabins = await Promise.all(matchingCabins.map(async (cabin) => {
          const availability = await this.flightBookingsService.availability(
            flight._id.toString(),
            cabin.category,
          );
          return {
            ...cabin,
            bookedSeats: availability.booked,
            heldSeats: availability.held,
            availableSeats: availability.available,
          };
        }));
        const availableCabins = cabins.filter(
          (cabin) => cabin.availableSeats >= passengerCount,
        );

        if (!airline || availableCabins.length === 0) {
          return null;
        }

        const comparablePrice = Math.min(
          ...availableCabins.map((cabin) => cabin.price),
        );
        const durationMinutes = Math.round(
          (flight.arrivalAtUtc.getTime() -
            flight.departureAtUtc.getTime()) /
            60000,
        );

        return {
          id: flight._id,
          airline,
          flightNumber: flight.flightNumber,
          departure: {
            airport: departureAirport.iataCode,
            localDateTime: this.formatLocalDateTime(
              flight.departureAtUtc,
              departureAirport.timeZone,
            ),
            utc: flight.departureAtUtc,
          },
          arrival: {
            airport: arrivalAirport.iataCode,
            localDateTime: this.formatLocalDateTime(
              flight.arrivalAtUtc,
              arrivalAirport.timeZone,
            ),
            utc: flight.arrivalAtUtc,
          },
          durationMinutes,
          comparablePrice,
          cabins: availableCabins,
        };
      }))).filter((flight) => flight !== null);

    const sortDirection =
      searchDto.sortOrder === SortOrder.DESC ? -1 : 1;
    outbound.sort((first, second) => {
      if (searchDto.sortBy === SearchSortBy.PRICE) {
        return (
          (first.comparablePrice - second.comparablePrice) *
          sortDirection
        );
      }

      if (searchDto.sortBy === SearchSortBy.DURATION) {
        return (
          (first.durationMinutes - second.durationMinutes) *
          sortDirection
        );
      }

      return (
        (new Date(first.departure.utc).getTime() -
          new Date(second.departure.utc).getTime()) *
        sortDirection
      );
    });

    if (searchDto.tripType === TripType.ONE_WAY) {
      return outbound;
    }

    const inbound = await this.search({
      ...searchDto,
      tripType: TripType.ONE_WAY,
      departureAirportCode: searchDto.arrivalAirportCode,
      arrivalAirportCode: searchDto.departureAirportCode,
      departureDate: searchDto.returnDate!,
      returnDate: undefined,
    });

    if (!Array.isArray(inbound)) {
      throw new BadRequestException(
        'Unable to build round-trip return options',
      );
    }

    return {
      tripType: TripType.ROUND_TRIP,
      outbound,
      inbound,
    };
  }

  async findDetails(flightId: string) {
    if (!Types.ObjectId.isValid(flightId)) {
      throw new BadRequestException('Invalid flight ID');
    }

    const flight = await this.flightModel.findById(flightId).lean().exec();
    if (!flight) {
      throw new NotFoundException('Flight not found');
    }

    const [airline, departureAirport, arrivalAirport] =
      await Promise.all([
        this.airlineModel
          .findById(flight.airlineId)
          .select('_id name code logo')
          .lean()
          .exec(),
        this.airportModel
          .findById(flight.departureAirportId)
          .select('_id iataCode name city country timeZone')
          .lean()
          .exec(),
        this.airportModel
          .findById(flight.arrivalAirportId)
          .select('_id iataCode name city country timeZone')
          .lean()
          .exec(),
      ]);

    if (!airline || !departureAirport || !arrivalAirport) {
      throw new NotFoundException(
        'Flight details reference missing data',
      );
    }

    const policy = await this.airlinesService.findCancellationPolicy(
      flight.airlineId.toString(),
    );

    return {
      id: flight._id,
      status: flight.status,
      airline,
      flightNumber: flight.flightNumber,
      departure: {
        airport: departureAirport,
        localDateTime: this.formatLocalDateTime(
          flight.departureAtUtc,
          departureAirport.timeZone,
        ),
        utc: flight.departureAtUtc,
      },
      arrival: {
        airport: arrivalAirport,
        localDateTime: this.formatLocalDateTime(
          flight.arrivalAtUtc,
          arrivalAirport.timeZone,
        ),
        utc: flight.arrivalAtUtc,
      },
      durationMinutes: Math.round(
        (flight.arrivalAtUtc.getTime() -
          flight.departureAtUtc.getTime()) /
          60000,
      ),
      cabins: await Promise.all(flight.cabins.map(async (cabin) => {
        const availability = flight.status === FlightStatus.SCHEDULED
          ? await this.flightBookingsService.availability(
              flight._id.toString(),
              cabin.category,
            )
          : { capacity: cabin.totalSeats, booked: 0, held: 0, available: 0 };
        return {
          category: cabin.category,
          totalSeats: cabin.totalSeats,
          bookedSeats: availability.booked,
          heldSeats: availability.held,
          availableSeats: availability.available,
          price: cabin.price,
          currency: cabin.currency,
          freeBaggageAllowanceKg: cabin.freeBaggageAllowanceKg,
          extraBaggagePrice: cabin.extraBaggagePrice,
          maxExtraBagsPerPassenger:
            cabin.maxExtraBagsPerPassenger,
          maxExtraBaggageWeightKg:
            cabin.freeBaggageAllowanceKg,
        };
      })),
      cancellationPolicy: policy
        ? { tiers: policy.tiers }
        : null,
    };
  }

  async getBookingReport(airlineId: string) {
    if (!Types.ObjectId.isValid(airlineId)) {
      throw new BadRequestException('Invalid airline ID');
    }
    const flights = await this.flightModel
      .find({ airlineId: new Types.ObjectId(airlineId) })
      .select('_id flightNumber departureAtUtc status')
      .sort({ departureAtUtc: -1 })
      .lean()
      .exec();
    const reports = await Promise.all(flights.map(async (flight) => ({
      flight: {
        id: flight._id,
        flightNumber: flight.flightNumber,
        departureAtUtc: flight.departureAtUtc,
        status: flight.status,
      },
      ...(await this.flightBookingsService.listForFlight(flight._id.toString())),
    })));
    return { airlineId, flights: reports };
  }

  async getBookingReportCsv(airlineId: string) {
    if (!Types.ObjectId.isValid(airlineId)) {
      throw new BadRequestException('Invalid airline ID');
    }
    const flights = await this.flightModel
      .find({ airlineId: new Types.ObjectId(airlineId) })
      .select('_id')
      .lean()
      .exec();
    const reports = await Promise.all(flights.map((flight) =>
      this.flightBookingsService.exportPassengerCsv(flight._id.toString()),
    ));
    const header = 'bookingReference,passengerName,cabinCategory,seatCount,status';
    const rows = reports.flatMap((report) => report.split(/\r?\n/).slice(1).filter(Boolean));
    return [header, ...rows].join('\r\n');
  }

  async update(
    flightId: string,
    moderatorAirlineId: string,
    updateFlightDto: UpdateFlightDto,
  ) {
    const flight = await this.findOwnedFlight(
      flightId,
      moderatorAirlineId,
    );
    const hasDepartureTime =
      updateFlightDto.departureLocalDateTime !== undefined;
    const hasArrivalTime =
      updateFlightDto.arrivalLocalDateTime !== undefined;
    const hasDepartureAirport =
      updateFlightDto.departureAirportCode !== undefined;
    const hasArrivalAirport =
      updateFlightDto.arrivalAirportCode !== undefined;

    if (
      hasDepartureTime !== hasArrivalTime ||
      hasDepartureAirport !== hasArrivalAirport
    ) {
      throw new BadRequestException(
        'Departure and arrival schedule fields must be provided together',
      );
    }

    if (
      (hasDepartureTime && !hasDepartureAirport) ||
      (hasDepartureAirport && !hasDepartureTime)
    ) {
      throw new BadRequestException(
        'Airport codes and local schedule times must be provided together',
      );
    }

    if (updateFlightDto.flightNumber !== undefined) {
      flight.flightNumber = updateFlightDto.flightNumber
        .trim()
        .toUpperCase();
    }

    if (hasDepartureTime && hasDepartureAirport) {
      const departureAirport =
        await this.referenceDataService.findAirportByIataCode(
          updateFlightDto.departureAirportCode!,
        );
      const arrivalAirport =
        await this.referenceDataService.findAirportByIataCode(
          updateFlightDto.arrivalAirportCode!,
        );

      if (!departureAirport) {
        throw new NotFoundException('Departure airport not found');
      }

      if (!arrivalAirport) {
        throw new NotFoundException('Arrival airport not found');
      }

      if (
        departureAirport._id.toString() ===
        arrivalAirport._id.toString()
      ) {
        throw new BadRequestException(
          'Departure and arrival airports must be different',
        );
      }

      const departureAtUtc = this.convertLocalDateTimeToUtc(
        updateFlightDto.departureLocalDateTime!,
        departureAirport.timeZone,
      );
      const arrivalAtUtc = this.convertLocalDateTimeToUtc(
        updateFlightDto.arrivalLocalDateTime!,
        arrivalAirport.timeZone,
      );

      if (departureAtUtc <= new Date()) {
        throw new BadRequestException(
          'Departure must be in the future',
        );
      }

      if (arrivalAtUtc <= departureAtUtc) {
        throw new BadRequestException(
          'Arrival must be after departure',
        );
      }

      flight.departureAirportId = departureAirport._id;
      flight.arrivalAirportId = arrivalAirport._id;
      flight.departureAtUtc = departureAtUtc;
      flight.arrivalAtUtc = arrivalAtUtc;
      flight.departureLocalDate =
        updateFlightDto.departureLocalDateTime!.slice(0, 10);
    }

    try {
      const savedFlight = await flight.save();
      if (hasDepartureTime && hasDepartureAirport) {
        const scheduleChange =
          await this.flightBookingsService.handleFlightScheduleChange(
            flight._id.toString(),
            flight.departureAtUtc,
            flight.arrivalAtUtc,
          );
        await Promise.all(scheduleChange.notifications.map((notification: {
          userId: string;
          bookingId: string;
          bookingReference: string;
          flightId: string;
          departureAtUtc: Date;
          arrivalAtUtc: Date;
        }) =>
          this.notificationsService.create(
            notification.userId,
            NotificationType.FLIGHT_SCHEDULE_CHANGE,
            'Flight schedule changed',
            `The schedule for flight ${flight.flightNumber} changed. Review your booking for updated times.`,
            {
              bookingId: notification.bookingId,
              bookingReference: notification.bookingReference,
              flightId: notification.flightId,
              departureAtUtc: notification.departureAtUtc,
              arrivalAtUtc: notification.arrivalAtUtc,
            },
          ),
        ));
      }
      return savedFlight;
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException(
          'Flight number already exists for this airline and departure date',
        );
      }

      throw error;
    }
  }

  async cancel(
    flightId: string,
    moderatorAirlineId: string,
  ) {
    const flight = await this.findOwnedFlight(
      flightId,
      moderatorAirlineId,
    );

    if (flight.status === FlightStatus.CANCELLED) {
      throw new ConflictException(
        'Flight is already cancelled',
      );
    }

    flight.status = FlightStatus.CANCELLED;
    const savedFlight = await flight.save();
    const impact = await this.flightBookingsService.handleFlightCancellation(
      flight._id.toString(),
    );
    await Promise.all(impact.notifications.map((notification: {
      userId: string;
      bookingId: string;
      bookingReference: string;
      status: string;
      reason: string;
    }) =>
      this.notificationsService.create(
        notification.userId,
        notification.status === 'cancelled'
          ? NotificationType.BOOKING_CANCELLED
          : NotificationType.BOOKING_EXPIRED,
        notification.status === 'cancelled'
          ? 'Your flight booking was cancelled'
          : 'Your flight booking hold expired',
        `Flight ${flight.flightNumber} was cancelled by the airline.`,
        {
          bookingId: notification.bookingId,
          bookingReference: notification.bookingReference,
          flightId: flight._id.toString(),
          reason: notification.reason,
        },
      ),
    ));
    return savedFlight;
  }

  async findCabins(flightId: string, moderatorAirlineId: string) {
    const flight = await this.findOwnedFlight(
      flightId,
      moderatorAirlineId,
    );
    return flight.cabins;
  }

  async addCabin(
    flightId: string,
    moderatorAirlineId: string,
    createCabinDto: CreateCabinInventoryDto,
  ) {
    const flight = await this.findOwnedFlight(
      flightId,
      moderatorAirlineId,
    );
    const category = createCabinDto.category;

    if (flight.cabins.some((cabin) => cabin.category === category)) {
      throw new ConflictException(
        'Cabin category already exists for this flight',
      );
    }

    flight.cabins.push({
      ...createCabinDto,
      currency: createCabinDto.currency.toUpperCase(),
      maxExtraBaggageWeightKg:
        createCabinDto.freeBaggageAllowanceKg,
    });
    await flight.save();
    return flight.cabins[flight.cabins.length - 1];
  }

  async updateCabin(
    flightId: string,
    category: string,
    moderatorAirlineId: string,
    updateCabinDto: UpdateCabinInventoryDto,
  ) {
    const flight = await this.findOwnedFlight(
      flightId,
      moderatorAirlineId,
    );
    const normalizedCategory = this.normalizeCabinCategory(category);
    const cabin = flight.cabins.find(
      (item) => item.category === normalizedCategory,
    );

    if (!cabin) {
      throw new NotFoundException('Cabin category not found');
    }

    if (updateCabinDto.totalSeats !== undefined) {
      const current = await this.flightBookingsService.availability(
        flightId,
        normalizedCategory,
      );
      if (updateCabinDto.totalSeats < current.booked + current.held) {
        throw new ConflictException(
          'Cabin capacity cannot be lower than booked seats plus active holds',
        );
      }
    }

    Object.assign(cabin, {
      ...updateCabinDto,
      ...(updateCabinDto.currency && {
        currency: updateCabinDto.currency.toUpperCase(),
      }),
      ...(updateCabinDto.freeBaggageAllowanceKg !== undefined && {
        maxExtraBaggageWeightKg:
          updateCabinDto.freeBaggageAllowanceKg,
      }),
    });
    await flight.save();
    return cabin;
  }

  async removeCabin(
    flightId: string,
    category: string,
    moderatorAirlineId: string,
  ) {
    const flight = await this.findOwnedFlight(
      flightId,
      moderatorAirlineId,
    );
    const normalizedCategory = this.normalizeCabinCategory(category);
    const cabinIndex = flight.cabins.findIndex(
      (item) => item.category === normalizedCategory,
    );

    if (cabinIndex === -1) {
      throw new NotFoundException('Cabin category not found');
    }

    const availability = await this.flightBookingsService.availability(
      flightId,
      normalizedCategory,
    );
    if (availability.booked + availability.held > 0) {
      throw new ConflictException(
        'A cabin with booked seats or active holds cannot be removed',
      );
    }

    flight.cabins.splice(cabinIndex, 1);
    await flight.save();
    return { message: 'Cabin category removed' };
  }

  private async findOwnedFlight(
    flightId: string,
    moderatorAirlineId: string,
  ): Promise<FlightDocument> {
    if (!Types.ObjectId.isValid(flightId)) {
      throw new BadRequestException('Invalid flight ID');
    }

    if (!Types.ObjectId.isValid(moderatorAirlineId)) {
      throw new BadRequestException('Invalid airline ID');
    }

    const flight = await this.flightModel.findById(flightId).exec();
    if (!flight) {
      throw new NotFoundException('Flight not found');
    }

    if (flight.airlineId.toString() !== moderatorAirlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to this flight airline',
      );
    }

    return flight;
  }

  private normalizeCabinCategory(category: string): CabinCategory {
    const normalized = category.trim().toLowerCase();
    if (!Object.values(CabinCategory).includes(normalized as CabinCategory)) {
      throw new BadRequestException('Invalid cabin category');
    }

    return normalized as CabinCategory;
  }

  private convertLocalDateTimeToUtc(
    localDateTime: string,
    timeZone: string,
  ): Date {
    const match = localDateTime.match(
      /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/,
    );

    if (!match) {
      throw new BadRequestException(
        'Local date-time must use YYYY-MM-DDTHH:mm format',
      );
    }

    const [
      ,
      yearText,
      monthText,
      dayText,
      hourText,
      minuteText,
    ] = match;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    const hour = Number(hourText);
    const minute = Number(minuteText);
    const baseUtc = new Date(
      Date.UTC(year, month - 1, day, hour, minute),
    );

    if (
      Number.isNaN(baseUtc.getTime()) ||
      baseUtc.getUTCFullYear() !== year ||
      baseUtc.getUTCMonth() !== month - 1 ||
      baseUtc.getUTCDate() !== day ||
      baseUtc.getUTCHours() !== hour ||
      baseUtc.getUTCMinutes() !== minute
    ) {
      throw new BadRequestException(
        'Local date-time is not valid',
      );
    }

    try {
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        timeZoneName: 'short',
      }).format(baseUtc);
    } catch {
      throw new BadRequestException(
        'Airport timezone is not valid',
      );
    }

    let utcTimestamp = baseUtc.getTime();

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(new Date(utcTimestamp));
      const values = Object.fromEntries(
        parts
          .filter(({ type }) => type !== 'literal')
          .map(({ type, value }) => [type, Number(value)]),
      );
      const displayedAsUtc = Date.UTC(
        values.year,
        values.month - 1,
        values.day,
        values.hour,
        values.minute,
      );
      utcTimestamp += baseUtc.getTime() - displayedAsUtc;
    }

    const result = new Date(utcTimestamp);
    const verified = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(result);

    if (
      verified !==
      `${yearText}-${monthText}-${dayText}, ${hourText}:${minuteText}`
    ) {
      throw new BadRequestException(
        'Local date-time does not exist in the airport timezone',
      );
    }

    return result;
  }

  private formatLocalDateTime(
    date: Date,
    timeZone: string,
  ): string {
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .format(date)
      .replace(' ', 'T');
  }
}
