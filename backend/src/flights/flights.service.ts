import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model, Types } from 'mongoose';

import {
  Airline,
  AirlineDocument,
} from '../airlines/schemas/airline.schema';
import { AirlinesService } from '../airlines/airlines.service';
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
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { BookingType } from '../payments/schemas/payment.schema';
import { RefundReason } from '../refunds/schemas/refund.schema';
import { RefundsService } from '../refunds/refunds.service';

type FlightSearchResponse = {
  tripType: TripType;
  outbound: object[];
  inbound?: object[];
};

@Injectable()
export class FlightsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FlightsService.name);
  private departedFlightTimer?: NodeJS.Timeout;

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
    private readonly refundsService: RefundsService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    void this.markDepartedFlights();
    this.departedFlightTimer = setInterval(() => {
      void this.markDepartedFlights();
    }, 60_000);
    this.departedFlightTimer.unref();
  }

  onModuleDestroy() {
    if (this.departedFlightTimer) clearInterval(this.departedFlightTimer);
  }

  private async markDepartedFlights() {
    try {
      await this.flightModel.updateMany(
        {
          status: FlightStatus.SCHEDULED,
          departureAtUtc: { $lte: new Date() },
        },
        { $set: { status: FlightStatus.DEPARTED } },
      ).exec();
    } catch (error) {
      this.logger.error(
        'Could not mark departed flights',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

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

    const passengerCount =
      searchDto.adults +
      searchDto.children;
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
      .select('_id name code baggagePolicy')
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
        departureAtUtc: { $gt: new Date() },
      })
      .sort({ departureAtUtc: 1 })
      .lean()
      .exec();

    const outbound = (
      await Promise.all(
        flights.map(async (flight) => {
        const airline = airlineById.get(flight.airlineId.toString());
        const configuredCabins = flight.cabins.filter(
          (cabin) =>
            (!searchDto.cabin || cabin.category === searchDto.cabin) &&
            (searchDto.minPrice === undefined ||
              cabin.price >= searchDto.minPrice) &&
            (searchDto.maxPrice === undefined ||
              cabin.price <= searchDto.maxPrice),
        );

        if (!airline || configuredCabins.length === 0) {
          return null;
        }

        const cabins = (
          await Promise.all(
            configuredCabins.map(async (cabin) => {
              const availability =
                await this.flightBookingsService.availability(
                  flight._id.toString(),
                  cabin.category,
                );
              return availability.available >= passengerCount
                ? {
                    ...cabin,
                    extraBaggagePrice:
                      airline.baggagePolicy?.extraBaggagePrice ?? cabin.extraBaggagePrice,
                    maxExtraBagsPerPassenger:
                      airline.baggagePolicy?.maxExtraBagsPerPassenger ?? cabin.maxExtraBagsPerPassenger,
                    availableSeats: availability.available,
                  }
                : null;
            }),
          )
        ).filter((cabin) => cabin !== null);

        if (cabins.length === 0) {
          return null;
        }

        const comparablePrice = Math.min(
          ...cabins.map((cabin) => cabin.price),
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
          cabins,
        };
        }),
      )
    )
      .filter((flight) => flight !== null);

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
          .select('_id name code logo baggagePolicy')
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

    const cabins = await Promise.all(
      flight.cabins.map(async (cabin) => {
        if (
          flight.status !== FlightStatus.SCHEDULED ||
          flight.departureAtUtc <= new Date()
        ) {
          return {
            ...cabin,
            extraBaggagePrice: airline.baggagePolicy?.extraBaggagePrice ?? cabin.extraBaggagePrice,
            maxExtraBagsPerPassenger: airline.baggagePolicy?.maxExtraBagsPerPassenger ?? cabin.maxExtraBagsPerPassenger,
            availableSeats: 0,
            bookedSeats: 0,
            heldSeats: 0,
          };
        }
        const availability = await this.flightBookingsService.availability(
          flight._id.toString(),
          cabin.category,
        );
        return {
          ...cabin,
          extraBaggagePrice:
            airline.baggagePolicy?.extraBaggagePrice ?? cabin.extraBaggagePrice,
          maxExtraBagsPerPassenger:
            airline.baggagePolicy?.maxExtraBagsPerPassenger ?? cabin.maxExtraBagsPerPassenger,
          availableSeats: availability.available,
          bookedSeats: availability.booked,
          heldSeats: availability.held,
        };
      }),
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
      cabins,
      cancellationPolicy: policy
        ? { tiers: policy.tiers }
        : null,
    };
  }

  async getBookingReport(
    flightId: string,
    moderatorAirlineId: string,
    page = 1,
  ) {
    await this.findOwnedFlight(flightId, moderatorAirlineId);
    return this.flightBookingsService.listForFlight(flightId, page);
  }

  async getBookingReportCsv(
    flightId: string,
    moderatorAirlineId: string,
  ) {
    await this.findOwnedFlight(flightId, moderatorAirlineId);
    return this.flightBookingsService.exportPassengerCsv(flightId);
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
    this.assertFlightIsScheduled(flight);
    const originalSchedule = {
      departureAirportId: flight.departureAirportId,
      arrivalAirportId: flight.arrivalAirportId,
      departureAtUtc: flight.departureAtUtc,
      arrivalAtUtc: flight.arrivalAtUtc,
      departureLocalDate: flight.departureLocalDate,
    };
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

      const airportsChanged =
        departureAirport._id.toString() !== flight.departureAirportId.toString() ||
        arrivalAirport._id.toString() !== flight.arrivalAirportId.toString();
      if (airportsChanged) {
        const [occupancy, hasAnyBookings] = await Promise.all([
          Promise.all(
          flight.cabins.map((cabin) =>
            this.flightBookingsService.availability(
              flightId,
              cabin.category,
            ),
          ),
          ),
          this.flightBookingsService.hasAnyBookingsForFlight(flightId),
        ]);
        if (
          hasAnyBookings ||
          occupancy.some(({ booked, held }) => booked + held > 0)
        ) {
          throw new ConflictException(
            'Flight airports cannot be changed after seats have been booked or held',
          );
        }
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
        let bookingUpdate: Record<string, any>;
        try {
          bookingUpdate = await this.flightBookingsService.handleFlightScheduleChange(
            flightId,
            savedFlight.departureAtUtc,
            savedFlight.arrivalAtUtc,
          );
        } catch (error) {
          await this.flightModel.updateOne(
            { _id: flight._id },
            { $set: originalSchedule },
          ).exec();
          throw error;
        }
        await this.notifyFlightPassengers(
          bookingUpdate.notifications ?? [],
          NotificationType.FLIGHT_SCHEDULE_CHANGE,
          'Flight schedule changed',
          () => `Your flight ${flight.flightNumber} schedule has changed.`,
        );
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

    this.assertFlightIsScheduled(flight);
    flight.status = FlightStatus.CANCELLED;
    const savedFlight = await flight.save();
    let bookingUpdate: Record<string, any>;
    try {
      bookingUpdate = await this.flightBookingsService.handleFlightCancellation(flightId);
    } catch (error) {
      await this.flightModel.updateOne(
        { _id: flight._id },
        { $set: { status: FlightStatus.SCHEDULED } },
      ).exec();
      throw error;
    }

    const refundResults = await Promise.all(
      (bookingUpdate.refunds ?? []).map(async (refund: Record<string, any>) => {
        try {
          const createdRefund = await this.refundsService.issueRefund(
            BookingType.FLIGHT,
            refund.bookingId,
            RefundReason.PROVIDER_CANCELLATION,
          );
          return {
            bookingId: refund.bookingId,
            refundId: createdRefund?.id ?? null,
            amount: createdRefund?.amount ?? 0,
            status: createdRefund?.status ?? null,
          };
        } catch (error) {
          this.logger.error(
            `Provider cancellation refund failed for booking ${refund.bookingId}`,
            error instanceof Error ? error.stack : undefined,
          );
          return {
            bookingId: refund.bookingId,
            error: error instanceof Error ? error.message : 'Refund failed',
          };
        }
      }),
    );
    const notificationFailures = await this.notifyFlightPassengers(
      bookingUpdate.notifications ?? [],
      NotificationType.BOOKING_CANCELLED,
      'Flight cancelled',
      (item) => `Flight ${flight.flightNumber} was cancelled. Booking ${item.bookingReference ?? ''} has been cancelled.`,
    );
    return {
      flight: savedFlight,
      affectedBookingCount: bookingUpdate.affectedBookingIds?.length ?? 0,
      refunds: refundResults,
      notificationFailures,
    };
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
    this.assertPlatformCurrency(createCabinDto.currency);
    const flight = await this.findOwnedFlight(
      flightId,
      moderatorAirlineId,
    );
    this.assertFlightIsScheduled(flight);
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
    if (updateCabinDto.currency) {
      this.assertPlatformCurrency(updateCabinDto.currency);
    }
    const flight = await this.findOwnedFlight(
      flightId,
      moderatorAirlineId,
    );
    this.assertFlightIsScheduled(flight);
    const normalizedCategory = this.normalizeCabinCategory(category);
    const cabin = flight.cabins.find(
      (item) => item.category === normalizedCategory,
    );

    if (!cabin) {
      throw new NotFoundException('Cabin category not found');
    }

    const updates = {
      ...updateCabinDto,
      ...(updateCabinDto.currency && {
        currency: updateCabinDto.currency.toUpperCase(),
      }),
      ...(updateCabinDto.freeBaggageAllowanceKg !== undefined && {
        maxExtraBaggageWeightKg:
          updateCabinDto.freeBaggageAllowanceKg,
      }),
    };
    return this.flightBookingsService.updateCabinInventory(
      flightId,
      normalizedCategory,
      updates,
    );
  }

  private assertPlatformCurrency(currency: string) {
    const platformCurrency = (
      this.configService.get<string>('PLATFORM_CURRENCY') ?? 'EGP'
    ).toUpperCase();
    if (currency.toUpperCase() !== platformCurrency) {
      throw new BadRequestException(
        `Cabin prices must use the platform currency (${platformCurrency})`,
      );
    }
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
    this.assertFlightIsScheduled(flight);
    const normalizedCategory = this.normalizeCabinCategory(category);
    const cabinIndex = flight.cabins.findIndex(
      (item) => item.category === normalizedCategory,
    );

    if (cabinIndex === -1) {
      throw new NotFoundException('Cabin category not found');
    }

    return this.flightBookingsService.removeCabinInventory(
      flightId,
      normalizedCategory,
    );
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

  private assertFlightIsScheduled(flight: FlightDocument) {
    if (
      flight.status !== FlightStatus.SCHEDULED ||
      flight.departureAtUtc <= new Date()
    ) {
      throw new ConflictException('Only future scheduled flights may be edited or cancelled');
    }
  }

  private async notifyFlightPassengers(
    recipients: Record<string, any>[],
    type: NotificationType,
    title: string,
    message: (recipient: Record<string, any>) => string,
  ) {
    const failures: string[] = [];
    for (const recipient of recipients) {
      try {
        await this.notificationsService.create(
          recipient.userId,
          type,
          title,
          message(recipient),
          {
            bookingId: recipient.bookingId,
            flightId: recipient.flightId,
            bookingReference: recipient.bookingReference,
          },
        );
      } catch (error) {
        failures.push(String(recipient.bookingId ?? recipient.userId));
        this.logger.error(
          `Could not create flight notification for booking ${recipient.bookingId ?? 'unknown'}`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
    return failures;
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
