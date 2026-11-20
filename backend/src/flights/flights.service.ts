import { platformCurrency, requirePlatformCurrency } from '../common/platform-currency';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Error as MongooseError, Model, Types } from 'mongoose';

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
export class FlightsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FlightsService.name);
  private departureSweep?: NodeJS.Timeout;

  onModuleInit() {
    const markDeparted = () => {
      void this.flightModel.updateMany(
        { status: FlightStatus.SCHEDULED, departureAtUtc: { $lte: new Date() } },
        { $set: { status: FlightStatus.DEPARTED } },
      ).catch(() => this.logger.warn('Could not update departed flights'));
    };
    this.departureSweep = setInterval(markDeparted, 30_000);
    this.departureSweep.unref();
  }

  onModuleDestroy() {
    if (this.departureSweep) clearInterval(this.departureSweep);
  }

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
      searchDto.returnDate.slice(0, 10) <
        searchDto.departureDate.slice(0, 10)
    ) {
      throw new BadRequestException(
        'Return date cannot be before departure date',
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
        departureAtUtc: { $gt: new Date() },
        status: FlightStatus.SCHEDULED,
      })
      .sort({ departureAtUtc: 1 })
      .lean()
      .exec();

    const currency = platformCurrency();
    const outbound = (await Promise.all(flights.map(async (flight) => {
        const airline = airlineById.get(flight.airlineId.toString());
        const matchingCabins = flight.cabins.filter(
          (cabin) =>
            cabin.currency === currency &&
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

    const start = ((searchDto.page ?? 1) - 1) * 10;
    const outboundPage = outbound.slice(start, start + 10);
    if (searchDto.tripType === TripType.ONE_WAY) {
      return outboundPage;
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
      outbound: outboundPage,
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
          freeBaggageAllowanceBags: cabin.freeBaggageAllowanceBags ?? 0,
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

  async getBookingReport(airlineId: string, page = 1) {
    if (!Types.ObjectId.isValid(airlineId)) {
      throw new BadRequestException('Invalid airline ID');
    }
    const flights = await this.flightModel
      .find({ airlineId: new Types.ObjectId(airlineId) })
      .select('_id flightNumber departureAtUtc status')
      .sort({ departureAtUtc: -1 })
      .lean()
      .exec();
    if (!Number.isSafeInteger(page) || page < 1) throw new BadRequestException('Invalid page');
    const start = (page - 1) * 10;
    const reports = await Promise.all(flights.slice(start, start + 10).map(async (flight) => ({
      flight: {
        id: flight._id,
        flightNumber: flight.flightNumber,
        departureAtUtc: flight.departureAtUtc,
        status: flight.status,
      },
      ...(await this.flightBookingsService.listForFlight(flight._id.toString())),
    })));
    return { airlineId, flights: reports, page, pageSize: 10, total: flights.length };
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
    this.requireScheduled(flight);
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

    if (hasDepartureAirport && !hasDepartureTime) {
      throw new BadRequestException('New airports require their local schedule times');
    }

    if (updateFlightDto.flightNumber !== undefined) {
      flight.flightNumber = updateFlightDto.flightNumber
        .trim()
        .toUpperCase();
    }

    if (hasDepartureTime) {
      const [departureAirport, arrivalAirport] = await Promise.all(
        hasDepartureAirport
          ? [
              this.referenceDataService.findAirportByIataCode(updateFlightDto.departureAirportCode!),
              this.referenceDataService.findAirportByIataCode(updateFlightDto.arrivalAirportCode!),
            ]
          : [
              this.airportModel.findById(flight.departureAirportId).exec(),
              this.airportModel.findById(flight.arrivalAirportId).exec(),
            ],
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

      const airportChanged =
        String(flight.departureAirportId) !== String(departureAirport._id) ||
        String(flight.arrivalAirportId) !== String(arrivalAirport._id);
      if (airportChanged) {
        if (flight.hasBooking || await this.flightBookingsService.hasBooking(String(flight._id))) {
          throw new ConflictException('Airports cannot change after a booking has been made');
        }
        flight.$where = { ...flight.$where, hasBooking: { $ne: true } };
      }

      flight.departureAirportId = departureAirport._id;
      flight.arrivalAirportId = arrivalAirport._id;
      flight.departureAtUtc = departureAtUtc;
      flight.arrivalAtUtc = arrivalAtUtc;
      flight.departureLocalDate =
        updateFlightDto.departureLocalDateTime!.slice(0, 10);
    }

    try {
      if (!hasDepartureTime) return await flight.save();
      await this.flightBookingsService.handleFlightScheduleChange(
        flight._id.toString(),
        flight.departureAtUtc,
        flight.arrivalAtUtc,
        async (session) => {
          const update = await this.flightModel.updateOne(
            { _id: flight._id, ...flight.$where },
            {
              $set: {
                flightNumber: flight.flightNumber,
                departureAirportId: flight.departureAirportId,
                arrivalAirportId: flight.arrivalAirportId,
                departureAtUtc: flight.departureAtUtc,
                arrivalAtUtc: flight.arrivalAtUtc,
                departureLocalDate: flight.departureLocalDate,
              },
            },
            { session, runValidators: true },
          );
          if (!update.matchedCount) {
            throw new ConflictException('Flight changed while the schedule was being edited');
          }
        },
        async (notifications, session) => {
          for (const notification of notifications) {
            await this.notificationsService.create(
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
              session,
            );
          }
        },
      );
      return flight;
    } catch (error) {
      if (error instanceof MongooseError.DocumentNotFoundError) {
        throw new ConflictException('Flight changed while the schedule was being edited');
      }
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
    this.requireScheduled(flight);

    const id = flight._id.toString();
    await this.flightBookingsService.handleFlightCancellation(
      id,
      async (session) => {
        const result = await this.flightModel.updateOne(
          { _id: flight._id, status: FlightStatus.SCHEDULED, departureAtUtc: { $gt: new Date() } },
          { $set: { status: FlightStatus.CANCELLED } },
          { session },
        );
        if (!result.matchedCount) throw new ConflictException('Flight is no longer scheduled');
      },
      async (impact, session) => {
        for (const notification of impact.notifications) {
          const cancelled = notification.status === 'cancelled';
          await this.notificationsService.create(
            notification.userId,
            cancelled ? NotificationType.BOOKING_CANCELLED : NotificationType.BOOKING_EXPIRED,
            cancelled ? 'Your flight booking was cancelled' : 'Your flight booking hold expired',
            `Flight ${flight.flightNumber} was cancelled by the airline.`,
            {
              bookingId: notification.bookingId,
              bookingReference: notification.bookingReference,
              flightId: id,
              reason: notification.reason,
            },
            session,
          );
        }
      },
    );
    flight.status = FlightStatus.CANCELLED;
    return flight;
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
    this.requireScheduled(flight);
    const category = createCabinDto.category;

    if (flight.cabins.some((cabin) => cabin.category === category)) {
      throw new ConflictException(
        'Cabin category already exists for this flight',
      );
    }

    this.requireBaggagePrice(createCabinDto.extraBaggagePrice, createCabinDto.maxExtraBagsPerPassenger);
    flight.cabins.push({
      ...createCabinDto,
      currency: requirePlatformCurrency(createCabinDto.currency),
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
    this.requireScheduled(flight);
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

    this.requireBaggagePrice(
      updateCabinDto.extraBaggagePrice ?? cabin.extraBaggagePrice,
      updateCabinDto.maxExtraBagsPerPassenger ?? cabin.maxExtraBagsPerPassenger,
    );
    Object.assign(cabin, {
      ...updateCabinDto,
      ...(updateCabinDto.currency && {
        currency: requirePlatformCurrency(updateCabinDto.currency),
      }),
      ...(updateCabinDto.freeBaggageAllowanceKg !== undefined && {
        maxExtraBaggageWeightKg:
          updateCabinDto.freeBaggageAllowanceKg,
      }),
    });
    await this.saveCabinChange(flight);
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
    this.requireScheduled(flight);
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
    await this.saveCabinChange(flight);
    return { message: 'Cabin category removed' };
  }

  private async saveCabinChange(flight: FlightDocument) {
    flight.$where = {
      ...flight.$where,
      bookingFence: flight.bookingFence ?? { $exists: false },
    };
    try {
      await flight.save();
    } catch (error) {
      if (error instanceof MongooseError.DocumentNotFoundError) {
        throw new ConflictException('Flight inventory changed. Try the edit again.');
      }
      throw error;
    }
  }

  private requireBaggagePrice(price: number, maxBags: number) {
    if (maxBags > 0 && price <= 0) {
      throw new BadRequestException('Extra bags require a positive price per bag');
    }
  }

  private requireScheduled(flight: FlightDocument) {
    if (flight.status !== FlightStatus.SCHEDULED || flight.departureAtUtc <= new Date()) {
      throw new ConflictException('Only scheduled flights can be changed');
    }
    flight.$where = { status: FlightStatus.SCHEDULED, departureAtUtc: { $gt: new Date() } };
  }

  async getFlightPassengerReport(flightId: string, airlineId: string, page: number) {
    await this.findOwnedFlight(flightId, airlineId);
    return this.flightBookingsService.listForFlight(flightId, page);
  }

  async getFlightPassengerCsv(flightId: string, airlineId: string) {
    await this.findOwnedFlight(flightId, airlineId);
    return this.flightBookingsService.exportPassengerCsv(flightId);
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
