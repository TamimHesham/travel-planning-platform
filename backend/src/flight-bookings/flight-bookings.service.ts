import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type { ClientSession, Connection } from 'mongoose';
import { Model, Types } from 'mongoose';
import { CreateFlightBookingDto } from './dto/create-flight-booking.dto';
import {
  FlightBooking,
  FlightBookingStatus,
  FlightPassengerType,
  FlightRefundStatus,
  FlightSeatClaim,
} from './schemas/flight-booking.schema';

const HOLD_MINUTES = 10;
const DAY_MS = 86_400_000;
const FLIGHT_COLLECTION = 'flights';
const AIRLINE_COLLECTION = 'airlines';
const AIRLINE_CANCELLATION_POLICY_COLLECTION = 'airlinecancellationpolicies';
type RecordValue = Record<string, any>;
type FlightSegmentContext = {
  source: RecordValue;
  cabin: RecordValue;
  snapshot: {
    flightId: Types.ObjectId;
    airlineId: Types.ObjectId;
    flightNumber: string;
    cabinCategory: string;
    departureAtUtc: Date;
    arrivalAtUtc: Date;
    pricePerSeat: number;
    currency: string;
    baggageSnapshot: RecordValue;
    cancellationPolicySnapshot: RecordValue | null;
  };
  totalSeats: number;
  price: number;
  freeBaggageAllowanceKg: number;
  extraBaggagePrice: number;
  maxExtraBagsPerPassenger: number;
};

function record(value: unknown): RecordValue {
  return value && typeof value === 'object' ? value as RecordValue : {};
}
function validObjectId(value: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(value)) throw new BadRequestException('Invalid MongoDB identifier');
  return new Types.ObjectId(value);
}
function ageAt(dateOfBirth: Date, at: Date): number {
  let age = at.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const hadBirthday = at.getUTCMonth() > dateOfBirth.getUTCMonth() ||
    (at.getUTCMonth() === dateOfBirth.getUTCMonth() && at.getUTCDate() >= dateOfBirth.getUTCDate());
  if (!hadBirthday) age -= 1;
  return age;
}
function refundPercent(policy: RecordValue | null, daysBefore: number): number {
  if (!policy) return 0;
  const tiers = Array.isArray(policy) ? policy : Array.isArray(policy.tiers) ? policy.tiers : Array.isArray(policy.cancellationTiers) ? policy.cancellationTiers : [];
  const applicable = tiers.map(record).filter((tier) =>
    Number(tier.daysBeforeDeparture ?? tier.daysBefore ?? tier.thresholdDays) <= daysBefore,
  ).sort((a, b) =>
    Number(b.daysBeforeDeparture ?? b.daysBefore ?? b.thresholdDays) - Number(a.daysBeforeDeparture ?? a.daysBefore ?? a.thresholdDays),
  )[0];
  const percentage = applicable?.refundPercentage ?? applicable?.refundPercent ?? policy.refundPercentage;
  return Number.isFinite(Number(percentage)) ? Math.max(0, Math.min(100, Number(percentage))) : 0;
}
function pdfEscape(value: unknown): string {
  return String(value ?? '').normalize('NFKD').replace(/[^\x20-\x7E]/g, '?').replace(/[\\()]/g, '\\$&');
}
function createSimplePdf(lines: string[]): Buffer {
  const text = lines.slice(0, 28).map((line, index) =>
    `BT /F1 ${index === 0 ? 18 : 11} Tf 48 ${790 - index * 25} Td (${pdfEscape(line)}) Tj ET`,
  ).join('\n');
  const stream = Buffer.from(text, 'ascii');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream.toString('ascii')}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'ascii');
}

@Injectable()
export class FlightBookingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FlightBookingsService.name);
  private sweepTimer?: NodeJS.Timeout;

  constructor(
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBooking>,
    @InjectModel(FlightSeatClaim.name) private readonly claimModel: Model<FlightSeatClaim>,
    @InjectConnection() private readonly connection: Connection,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    this.sweepTimer = setInterval(() => {
      void this.expireHolds().catch((error: unknown) => this.logger.error('Flight hold sweep failed', error instanceof Error ? error.stack : undefined));
      void this.completeArrivedBookings().catch((error: unknown) => this.logger.error('Flight completion sweep failed', error instanceof Error ? error.stack : undefined));
    }, 30_000);
    this.sweepTimer.unref();
  }

  onModuleDestroy() {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  private async flightById(id: string, session?: ClientSession): Promise<RecordValue> {
    const flight = await this.connection.collection(FLIGHT_COLLECTION).findOne({ _id: validObjectId(id) }, { session });
    if (!flight) throw new NotFoundException(`Flight ${id} was not found`);
    return flight as RecordValue;
  }

  private cabin(flight: RecordValue, cabinCategory: string): RecordValue {
    const cabins = Array.isArray(flight.cabins) ? flight.cabins.map(record) : [];
    const cabin = cabins.find((entry) => entry.category === cabinCategory);
    if (!cabin) throw new BadRequestException(`Cabin category ${cabinCategory} is not available for this flight`);
    return cabin;
  }

  private assertScheduled(flight: RecordValue) {
    if (flight.status !== 'scheduled') throw new ConflictException('Only scheduled flights can be booked');
    const departure = new Date(flight.departureAtUtc);
    if (!Number.isFinite(departure.getTime()) || departure <= new Date()) {
      throw new ConflictException('This flight has already departed or has an invalid departure time');
    }
  }

  private async cancellationPolicy(airlineId: unknown, session: ClientSession): Promise<RecordValue | null> {
    if (!airlineId || !Types.ObjectId.isValid(String(airlineId))) {
      throw new ConflictException('Flight airline data is incomplete');
    }
    const airline = await this.connection.collection(AIRLINE_COLLECTION).findOne({ _id: new Types.ObjectId(String(airlineId)) }, { session });
    if (!airline) throw new NotFoundException('The airline for this flight was not found');
    await this.connection.collection(AIRLINE_COLLECTION).updateOne({ _id: airline._id }, { $inc: { bookingFence: 1 } }, { session });
    const source = record(airline);
    if (source.isActive === false || source.active === false || ['inactive', 'deactivated'].includes(String(source.status ?? '').toLowerCase())) {
      throw new ConflictException('This airline is not accepting bookings');
    }
    const configuredPolicy = await this.connection
      .collection(AIRLINE_CANCELLATION_POLICY_COLLECTION)
      .findOne({ airlineId: airline._id }, { session });
    const policy = configuredPolicy ?? source.cancellationPolicy ?? source.cancellationTiers ?? record(source.policies).cancellationPolicy ?? record(source.policies).cancellationTiers ?? null;
    return policy ? record(policy) : null;
  }

  private async assertAirlineBookable(airlineId: Types.ObjectId | string, session: ClientSession) {
    const airline = await this.connection.collection(AIRLINE_COLLECTION).findOne(
      { _id: validObjectId(String(airlineId)) }, { session },
    );
    if (!airline) throw new NotFoundException('The airline for this flight was not found');
    await this.connection.collection(AIRLINE_COLLECTION).updateOne({ _id: airline._id }, { $inc: { bookingFence: 1 } }, { session });
    const source = record(airline);
    if (source.isActive === false || source.active === false || ['inactive', 'deactivated'].includes(String(source.status ?? '').toLowerCase())) {
      throw new ConflictException('This airline is not accepting bookings');
    }
  }

  private async makeSegment(flightId: string, cabinCategory: string, session: ClientSession) {
    const flight = await this.flightById(flightId, session);
    await this.fenceFlightInventory(flightId, session);
    this.assertScheduled(flight);
    const cabin = this.cabin(flight, cabinCategory);
    const totalSeats = Number(cabin.totalSeats);
    const price = Number(cabin.price);
    const freeBaggageAllowanceKg = Number(cabin.freeBaggageAllowanceKg);
    const freeBaggageAllowanceBags = Number(cabin.freeBaggageAllowanceBags ?? cabin.freeBagsAllowed ?? 0);
    const airlineForBaggage = await this.connection.collection(AIRLINE_COLLECTION)
      .findOne({ _id: new Types.ObjectId(String(flight.airlineId)) }, { session });
    const airlineBaggagePolicy = record(airlineForBaggage?.baggagePolicy);
    const extraBaggagePrice = Number(
      airlineBaggagePolicy.extraBaggagePrice ?? cabin.extraBaggagePrice,
    );
    const maxExtraBagsPerPassenger = Number(
      airlineBaggagePolicy.maxExtraBagsPerPassenger ?? cabin.maxExtraBagsPerPassenger ?? 0,
    );
    const departureAtUtc = new Date(flight.departureAtUtc);
    const arrivalAtUtc = new Date(flight.arrivalAtUtc);
    if (!Number.isInteger(totalSeats) || totalSeats < 1 || !Number.isFinite(price) || price <= 0 ||
        !Number.isFinite(freeBaggageAllowanceKg) || freeBaggageAllowanceKg < 0 ||
        (freeBaggageAllowanceBags !== null && (!Number.isInteger(Number(freeBaggageAllowanceBags)) || Number(freeBaggageAllowanceBags) < 0)) ||
        !Number.isFinite(extraBaggagePrice) || extraBaggagePrice <= 0 ||
        !Number.isInteger(maxExtraBagsPerPassenger) || maxExtraBagsPerPassenger < 0 ||
        !Number.isFinite(arrivalAtUtc.getTime()) || arrivalAtUtc <= departureAtUtc) {
      throw new ConflictException('Flight cabin or schedule data is incomplete');
    }
    const airlineId = flight.airlineId;
    const policy = await this.cancellationPolicy(airlineId, session);
    return {
      source: flight,
      cabin,
      snapshot: {
        flightId: new Types.ObjectId(flightId),
        airlineId: new Types.ObjectId(String(airlineId)),
        flightNumber: String(flight.flightNumber ?? ''),
        cabinCategory,
        departureAtUtc,
        arrivalAtUtc,
        pricePerSeat: price,
        currency: this.assertPlatformCurrency(String(cabin.currency)),
        baggageSnapshot: { freeBaggageAllowanceBags, freeBaggageAllowanceKg, extraBaggagePrice, maxExtraBagsPerPassenger },
        cancellationPolicySnapshot: policy,
      },
      totalSeats,
      price,
      freeBaggageAllowanceKg,
      extraBaggagePrice,
      maxExtraBagsPerPassenger,
    };
  }

  private assertPlatformCurrency(currency: string): string {
    const platformCurrency = (
      this.configService.get<string>('PLATFORM_CURRENCY') ?? 'EGP'
    ).toUpperCase();
    const normalized = currency.toUpperCase();
    if (normalized !== platformCurrency) {
      throw new ConflictException(
        `Flight cabin currency must match platform currency (${platformCurrency})`,
      );
    }
    return normalized;
  }

  private validatePassengers(passengers: CreateFlightBookingDto['passengers'], departure: Date) {
    const adults = passengers.filter((passenger) => passenger.passengerType === FlightPassengerType.ADULT).length;
    const infants = passengers.filter((passenger) => passenger.passengerType === FlightPassengerType.INFANT).length;
    if (adults < 1) throw new BadRequestException('A flight booking must include at least one adult');
    if (infants > adults) throw new BadRequestException('A booking cannot include more infants than adults');
    for (const passenger of passengers) {
      const dob = new Date(passenger.dateOfBirth);
      if (!Number.isFinite(dob.getTime()) || dob >= departure) throw new BadRequestException('Passenger date of birth must be before departure');
      const age = ageAt(dob, departure);
      const expected = age < 2 ? FlightPassengerType.INFANT : age < 12 ? FlightPassengerType.CHILD : FlightPassengerType.ADULT;
      if (expected !== passenger.passengerType) throw new BadRequestException(`Passenger ${passenger.firstName} ${passenger.lastName} type does not match age on the outbound departure date`);
    }
  }

  private async fenceAccount(userId: Types.ObjectId | string, session: ClientSession, requireActive = false) {
    const result = await this.connection.collection('users').updateOne(
      { _id: new Types.ObjectId(String(userId)), status: requireActive ? 'active' : { $ne: 'deleted' } },
      { $inc: { bookingFence: 1 } }, { session },
    );
    if (result.matchedCount !== 1) throw new ConflictException('The booking account is unavailable or deactivated');
  }

  async create(userId: string, dto: CreateFlightBookingDto) {
    return this.createHold(userId, dto);
  }

  async createHold(userId: string, dto: CreateFlightBookingDto) {
    if (dto.segments.length < 1 || dto.segments.length > 2) throw new BadRequestException('A booking must have one flight or an outbound and return flight');
    if (new Set(dto.segments.map((segment) => segment.flightId)).size !== dto.segments.length) throw new BadRequestException('A flight cannot be used for both trip segments');
    const session = await this.connection.startSession();
    const bookingId = new Types.ObjectId();
    const holdExpiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);
    let result: RecordValue | undefined;
    try {
      await session.withTransaction(async () => {
        await this.fenceAccount(userId, session, true);
        const segments: FlightSegmentContext[] = [];
        for (const segment of dto.segments) segments.push(await this.makeSegment(segment.flightId, segment.cabinCategory, session));
        if (segments.length === 2 && segments[1].snapshot.departureAtUtc <= segments[0].snapshot.arrivalAtUtc) {
          throw new BadRequestException('The return flight must depart after the outbound flight arrives');
        }
        const outboundDeparture = segments[0].snapshot.departureAtUtc as Date;
        this.validatePassengers(dto.passengers, outboundDeparture);
        const currency = segments[0].snapshot.currency;
        if (segments.some((segment) => segment.snapshot.currency !== currency)) throw new ConflictException('All trip segments must use the same platform currency');

        const normalizedPassengers = dto.passengers.map((passenger) => {
          const extraBags = passenger.extraBags ?? 0;
          const weights = passenger.extraBaggageWeightsKg ?? [];
          if (weights.length !== extraBags) throw new BadRequestException('Provide one weight for each selected extra bag');
          if (segments.some((segment) => extraBags > segment.maxExtraBagsPerPassenger || weights.some((weight) => weight > segment.freeBaggageAllowanceKg))) {
            throw new BadRequestException('Extra baggage exceeds an allowance on one of the trip segments');
          }
          return { ...passenger, dateOfBirth: new Date(passenger.dateOfBirth), extraBags, extraBaggageWeightsKg: weights };
        });
        const seatPassengers = normalizedPassengers.filter((passenger) => passenger.passengerType !== FlightPassengerType.INFANT);
        const infants = normalizedPassengers.filter((passenger) => passenger.passengerType === FlightPassengerType.INFANT);
        let totalPrice = 0;
        for (const segment of segments) {
          if (seatPassengers.length > segment.totalSeats) throw new ConflictException('Passenger count exceeds the cabin capacity');
          const activeClaims = await this.claimModel.find({
            flightId: segment.snapshot.flightId,
            cabinClass: segment.snapshot.cabinCategory,
            $or: [{ state: 'booked' }, { state: 'held', holdExpiresAt: { $gt: new Date() } }],
          }).session(session).select('slot').lean().exec();
          const used = new Set(activeClaims.map((claim) => claim.slot));
          const freeSlots = Array.from({ length: segment.totalSeats }, (_, slot) => slot).filter((slot) => !used.has(slot));
          if (freeSlots.length < seatPassengers.length) throw new ConflictException('Not enough seats remain in a selected cabin');

          const cabinCategory = segment.snapshot.cabinCategory;
          await this.claimModel.deleteMany({ flightId: segment.snapshot.flightId, cabinClass: cabinCategory, holdExpiresAt: { $lte: new Date() } }, { session });
          const claims = freeSlots.slice(0, seatPassengers.length).map((slot) => ({
            flightId: segment.snapshot.flightId,
            cabinClass: cabinCategory,
            slot,
            bookingId,
            holdExpiresAt,
            state: 'held' as const,
          }));
          if (claims.length) await this.claimModel.insertMany(claims, { session, ordered: true });
          totalPrice += seatPassengers.length * segment.price + infants.length * segment.price * 0.1;
          totalPrice += normalizedPassengers.reduce((sum, passenger) => sum + passenger.extraBags * segment.extraBaggagePrice, 0);
        }

        const booking = new this.bookingModel({
          _id: bookingId,
          userId: validObjectId(userId),
          flightId: segments[0].snapshot.flightId,
          cabinClass: segments[0].snapshot.cabinCategory,
          segments: segments.map((segment) => segment.snapshot),
          finalArrivalAtUtc: segments[segments.length - 1].snapshot.arrivalAtUtc,
          passengers: normalizedPassengers,
          totalPrice: Math.round(totalPrice * 100) / 100,
          currency,
          bookingReference: `FL-${randomBytes(6).toString('hex').toUpperCase()}`,
          status: FlightBookingStatus.PENDING_PAYMENT,
          holdExpiresAt,
          policiesAcceptedAt: null,
        });
        await booking.save({ session });
        result = booking.toObject() as RecordValue;
      });
      return result;
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) throw new ConflictException('Inventory changed during the request; please retry');
      throw error;
    } finally {
      await session.endSession();
    }
  }

  /**
   * Update provider-owned cabin fields while serializing the write with seat
   * holds. A concurrent hold writes the same flight fence in its transaction.
   */
  async updateCabinInventory(
    flightId: string,
    cabinCategory: string,
    updates: RecordValue,
  ) {
    const flightObjectId = validObjectId(flightId);
    const allowedFields = new Set([
      'totalSeats',
      'price',
      'currency',
      'freeBaggageAllowanceKg',
      'freeBaggageAllowanceBags',
      'extraBaggagePrice',
      'maxExtraBagsPerPassenger',
      'maxExtraBaggageWeightKg',
    ]);
    const fields = Object.entries(updates).filter(
      ([field, value]) => allowedFields.has(field) && value !== undefined,
    );
    if (fields.length === 0) {
      throw new BadRequestException('At least one cabin field must be updated');
    }
    if (
      updates.totalSeats !== undefined &&
      (!Number.isInteger(updates.totalSeats) || updates.totalSeats < 1)
    ) {
      throw new BadRequestException('Cabin seat capacity must be a positive integer');
    }

    const session = await this.connection.startSession();
    let updatedCabin: RecordValue | null = null;
    try {
      await session.withTransaction(async () => {
        const flight = await this.flightById(flightId, session);
        if (flight.status !== 'scheduled' || new Date(flight.departureAtUtc) <= new Date()) {
          throw new ConflictException('Only future scheduled flights may be edited');
        }
        await this.fenceFlightInventory(flightId, session);
        const cabin = this.cabin(flight, cabinCategory);
        if (
          updates.totalSeats !== undefined &&
          updates.totalSeats < Number(cabin.totalSeats)
        ) {
          const now = new Date();
          const [booked, held] = await Promise.all([
            this.claimModel.countDocuments({
              flightId: flightObjectId,
              cabinClass: cabinCategory,
              state: 'booked',
            }).session(session),
            this.claimModel.countDocuments({
              flightId: flightObjectId,
              cabinClass: cabinCategory,
              state: 'held',
              holdExpiresAt: { $gt: now },
            }).session(session),
          ]);
          if (updates.totalSeats < booked + held) {
            throw new ConflictException(
              'Seat capacity cannot be reduced below seats already booked or held',
            );
          }
        }

        const set = Object.fromEntries(
          fields.map(([field, value]) => [`cabins.$[cabin].${field}`, value]),
        );
        await this.connection.collection(FLIGHT_COLLECTION).updateOne(
          { _id: flightObjectId },
          { $set: set },
          { session, arrayFilters: [{ 'cabin.category': cabinCategory }] },
        );
        const saved = await this.flightById(flightId, session);
        updatedCabin = this.cabin(saved, cabinCategory);
      });
      return updatedCabin;
    } finally {
      await session.endSession();
    }
  }

  /** Remove an empty cabin atomically with concurrent hold creation. */
  async removeCabinInventory(flightId: string, cabinCategory: string) {
    const flightObjectId = validObjectId(flightId);
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const flight = await this.flightById(flightId, session);
        if (flight.status !== 'scheduled' || new Date(flight.departureAtUtc) <= new Date()) {
          throw new ConflictException('Only future scheduled flights may be edited');
        }
        await this.fenceFlightInventory(flightId, session);
        this.cabin(flight, cabinCategory);
        const now = new Date();
        const [booked, held] = await Promise.all([
          this.claimModel.countDocuments({
            flightId: flightObjectId,
            cabinClass: cabinCategory,
            state: 'booked',
          }).session(session),
          this.claimModel.countDocuments({
            flightId: flightObjectId,
            cabinClass: cabinCategory,
            state: 'held',
            holdExpiresAt: { $gt: now },
          }).session(session),
        ]);
        if (booked + held > 0) {
          throw new ConflictException('Cabin cannot be removed while seats are booked or held');
        }
        const remainingCabins = (Array.isArray(flight.cabins) ? flight.cabins : [])
          .map(record)
          .filter((cabin) => cabin.category !== cabinCategory);
        await this.connection.collection(FLIGHT_COLLECTION).updateOne(
          { _id: flightObjectId },
          { $set: { cabins: remainingCabins } },
          { session },
        );
      });
      return { message: 'Cabin category removed' };
    } finally {
      await session.endSession();
    }
  }

  private async fenceFlightInventory(flightId: string, session: ClientSession) {
    const result = await this.connection.collection(FLIGHT_COLLECTION).updateOne(
      { _id: validObjectId(flightId) },
      { $inc: { inventoryFence: 1 } },
      { session },
    );
    if (result.matchedCount !== 1) throw new NotFoundException(`Flight ${flightId} was not found`);
  }

  async availability(flightId: string, cabinCategory: string) {
    const flight = await this.flightById(flightId);
    this.assertScheduled(flight);
    const cabin = this.cabin(flight, cabinCategory);
    const capacity = Number(cabin.totalSeats);
    const now = new Date();
    const [booked, held] = await Promise.all([
      this.claimModel.countDocuments({ flightId: validObjectId(flightId), cabinClass: cabinCategory, state: 'booked' }),
      this.claimModel.countDocuments({ flightId: validObjectId(flightId), cabinClass: cabinCategory, state: 'held', holdExpiresAt: { $gt: now } }),
    ]);
    return { flightId, cabinCategory, capacity, booked, held, available: Math.max(0, capacity - booked - held) };
  }

  async recordPolicyAcceptance(userId: string, bookingId: string) {
    const booking = await this.bookingModel.findOneAndUpdate(
      { _id: validObjectId(bookingId), userId: validObjectId(userId), status: FlightBookingStatus.PENDING_PAYMENT, holdExpiresAt: { $gt: new Date() } },
      { $set: { policiesAcceptedAt: new Date() } },
      { new: true },
    ).lean().exec();
    if (!booking) throw new ConflictException('Only an active pending booking can record policy acceptance');
    return booking;
  }

  async confirmPayment(bookingId: string, paymentId: string) {
    const session = await this.connection.startSession();
    try {
      let result: RecordValue | null = null;
      await session.withTransaction(async () => {
        const booking = await this.bookingModel.findById(validObjectId(bookingId)).session(session).exec();
        if (!booking) throw new NotFoundException('Flight booking was not found');
        if (booking.status === FlightBookingStatus.CONFIRMED && booking.paymentId === paymentId) { result = booking.toObject() as RecordValue; return; }
        if (booking.status !== FlightBookingStatus.PENDING_PAYMENT || !booking.holdExpiresAt || booking.holdExpiresAt <= new Date()) {
          throw new ConflictException('Payment cannot confirm an expired or non-pending booking');
        }
        await this.fenceAccount(booking.userId, session);
        if (!booking.policiesAcceptedAt) throw new ConflictException('Provider policies must be accepted before payment');
        for (const segment of booking.segments) {
          const flight = await this.flightById(segment.flightId.toString(), session);
          this.assertScheduled(flight);
          await this.assertAirlineBookable(segment.airlineId, session);
        }
        const expectedSeatClaims = booking.passengers.filter((passenger) => passenger.passengerType !== FlightPassengerType.INFANT).length * booking.segments.length;
        const activeSeatClaims = await this.claimModel.countDocuments({
          bookingId: booking._id,
          state: 'held',
          holdExpiresAt: { $gt: new Date() },
        }).session(session);
        if (activeSeatClaims !== expectedSeatClaims) {
          throw new ConflictException('The active seat hold is incomplete; payment cannot confirm this booking');
        }
        booking.status = FlightBookingStatus.CONFIRMED;
        booking.paymentId = paymentId;
        booking.holdExpiresAt = null;
        await booking.save({ session });
        await this.claimModel.updateMany({ bookingId: booking._id }, { $set: { state: 'booked', holdExpiresAt: null } }, { session });
        result = booking.toObject() as RecordValue;
      });
      return result;
    } finally { await session.endSession(); }
  }

  async expireHolds() {
    const stale = await this.bookingModel.find({ status: FlightBookingStatus.PENDING_PAYMENT, holdExpiresAt: { $lte: new Date() } }).select('_id').lean().exec();
    const expiredBookingIds: string[] = [];
    for (const item of stale) {
      const session = await this.connection.startSession();
      try {
        await session.withTransaction(async () => {
          const expired = await this.bookingModel.findOneAndUpdate(
            { _id: item._id, status: FlightBookingStatus.PENDING_PAYMENT, holdExpiresAt: { $lte: new Date() } },
            { $set: { status: FlightBookingStatus.EXPIRED, holdExpiresAt: null } },
            { new: true, session },
          ).select('_id').lean().exec();
          if (expired) {
            await this.claimModel.deleteMany({ bookingId: expired._id }, { session });
            expiredBookingIds.push(String(expired._id));
          }
        });
      } finally { await session.endSession(); }
    }
    return { expiredBookingIds };
  }

  private async completeArrivedBookings() {
    const now = new Date();
    await this.bookingModel.updateMany(
      { status: FlightBookingStatus.CONFIRMED, finalArrivalAtUtc: { $lte: now } },
      { $set: { status: FlightBookingStatus.COMPLETED, completedAt: now } },
    );
  }

  private async refreshUserBookings(userId: string) {
    await this.bookingModel.updateMany(
      { userId: validObjectId(userId), status: FlightBookingStatus.PENDING_PAYMENT, holdExpiresAt: { $lte: new Date() } },
      { $set: { status: FlightBookingStatus.EXPIRED, holdExpiresAt: null } },
    );
    await this.completeArrivedBookings();
  }

  async listMine(userId: string, page = 1) {
    await this.refreshUserBookings(userId);
    const pageNumber = Math.max(1, Number(page) || 1);
    const total = await this.bookingModel.countDocuments({ userId: validObjectId(userId) });
    const bookings = await this.bookingModel.find({ userId: validObjectId(userId) }).sort({ createdAt: -1 }).skip((pageNumber - 1) * 10).limit(10).lean().exec();
    const now = Date.now();
    const groups = { upcoming: [] as RecordValue[], past: [] as RecordValue[], cancelled: [] as RecordValue[] };
    for (const booking of bookings as RecordValue[]) {
      if (booking.status === FlightBookingStatus.CANCELLED || booking.status === FlightBookingStatus.EXPIRED) groups.cancelled.push(booking);
      else if (booking.status === FlightBookingStatus.COMPLETED || new Date(booking.finalArrivalAtUtc).getTime() <= now) groups.past.push(booking);
      else groups.upcoming.push(booking);
    }
    return { ...groups, pagination: { page: pageNumber, pageSize: 10, total, pages: Math.ceil(total / 10) } };
  }

  async getMine(userId: string, bookingId: string) {
    await this.refreshUserBookings(userId);
    const booking = await this.bookingModel.findOne({ _id: validObjectId(bookingId), userId: validObjectId(userId) }).lean().exec();
    if (!booking) throw new NotFoundException('Flight booking was not found');
    return booking;
  }

  async getETicket(userId: string, bookingId: string) {
    const booking = await this.bookingModel.findOne({ _id: validObjectId(bookingId), userId: validObjectId(userId), status: { $in: [FlightBookingStatus.CONFIRMED, FlightBookingStatus.COMPLETED] } }).lean().exec() as unknown as RecordValue | null;
    if (!booking) throw new NotFoundException('Confirmed e-ticket was not found');
    const lines = [
      'Travel Platform E-ticket',
      `Booking reference: ${booking.bookingReference}`,
      `Passenger(s): ${booking.passengers.map((passenger: RecordValue) => `${passenger.firstName} ${passenger.lastName}`).join(', ')}`,
      ...booking.segments.map((segment: RecordValue, index: number) =>
        `Segment ${index + 1}: ${segment.flightNumber} | ${segment.cabinCategory} | ${new Date(segment.departureAtUtc).toISOString()}`,
      ),
      `Total: ${booking.totalPrice.toFixed(2)} ${booking.currency}`,
      'Present a valid travel document at check-in.',
    ];
    return { fileName: `e-ticket-${booking.bookingReference}.pdf`, buffer: createSimplePdf(lines) };
  }

  async cancellationQuote(userId: string, bookingId: string) {
    const booking = await this.bookingModel.findOne({ _id: validObjectId(bookingId), userId: validObjectId(userId) }).lean().exec() as unknown as RecordValue | null;
    if (!booking) throw new NotFoundException('Flight booking was not found');
    if (booking.status !== FlightBookingStatus.CONFIRMED) throw new ConflictException('Only confirmed bookings may be cancelled');
    const departure = new Date(booking.segments[0].departureAtUtc);
    const daysBefore = Math.floor((departure.getTime() - Date.now()) / DAY_MS);
    if (daysBefore < 0) throw new ConflictException('A flight booking cannot be cancelled after departure');
    const percentage = refundPercent(record(booking.segments[0].cancellationPolicySnapshot), daysBefore);
    return { bookingId, eligible: true, daysBeforeDeparture: daysBefore, refundPercentage: percentage, refundAmount: Math.round(booking.totalPrice * percentage) / 100, currency: booking.currency };
  }

  async cancel(userId: string, bookingId: string) {
    const session = await this.connection.startSession();
    try {
      let result: RecordValue | null = null;
      await session.withTransaction(async () => {
        const booking = await this.bookingModel.findOne({ _id: validObjectId(bookingId), userId: validObjectId(userId) }).session(session).exec();
        if (!booking) throw new NotFoundException('Flight booking was not found');
        if (booking.status !== FlightBookingStatus.CONFIRMED) throw new ConflictException('Only confirmed bookings may be cancelled');
        const outbound = booking.segments[0];
        const daysBefore = Math.floor((outbound.departureAtUtc.getTime() - Date.now()) / DAY_MS);
        if (daysBefore < 0) throw new ConflictException('A flight booking cannot be cancelled after departure');
        const policy = record(outbound.cancellationPolicySnapshot);
        const percentage = refundPercent(policy, daysBefore);
        booking.refundAmount = Math.round(booking.totalPrice * percentage) / 100;
        booking.refundStatus = booking.refundAmount > 0 ? FlightRefundStatus.PENDING : null;
        booking.status = FlightBookingStatus.CANCELLED;
        booking.cancelledAt = new Date();
        booking.cancellationReason = 'user_cancelled';
        await booking.save({ session });
        await this.claimModel.deleteMany({ bookingId: booking._id }, { session });
        result = { booking: booking.toObject(), refundAmount: booking.refundAmount, refundStatus: booking.refundStatus };
      });
      return result;
    } finally { await session.endSession(); }
  }

  /** Task 2 calls this after persisting a provider-initiated flight cancellation. */
  async handleFlightCancellation(flightId: string) {
    const flightObjectId = validObjectId(flightId);
    const session = await this.connection.startSession();
    try {
      let result: RecordValue = { flightId, affectedBookingIds: [], refunds: [] };
      await session.withTransaction(async () => {
        const bookings = await this.bookingModel.find({
          $or: [{ flightId: flightObjectId }, { 'segments.flightId': flightObjectId }],
          status: { $in: [FlightBookingStatus.PENDING_PAYMENT, FlightBookingStatus.CONFIRMED] },
        }).session(session).exec();
        const refunds: RecordValue[] = [];
        const ids = [];
        for (const booking of bookings) {
          ids.push(booking._id);
          const wasConfirmed = booking.status === FlightBookingStatus.CONFIRMED;
          booking.status = wasConfirmed ? FlightBookingStatus.CANCELLED : FlightBookingStatus.EXPIRED;
          booking.cancelledAt = new Date();
          booking.cancellationReason = 'provider_cancelled_flight';
          booking.refundAmount = wasConfirmed ? booking.totalPrice : 0;
          booking.refundStatus = wasConfirmed ? FlightRefundStatus.PENDING : null;
          booking.holdExpiresAt = null;
          await booking.save({ session });
          if (wasConfirmed && booking.refundAmount > 0) refunds.push({
            bookingId: booking._id.toString(), paymentId: booking.paymentId,
            userId: booking.userId.toString(), amount: booking.refundAmount, currency: booking.currency,
          });
        }
        if (ids.length) await this.claimModel.deleteMany({ bookingId: { $in: ids } }, { session });
        result = {
          flightId,
          affectedBookingIds: ids.map(String),
          refunds,
          notifications: bookings.map((booking) => ({
            userId: booking.userId.toString(),
            bookingId: booking._id.toString(),
            bookingReference: booking.bookingReference,
            status: booking.status,
            reason: 'flight_cancelled',
          })),
        };
      });
      return result;
    } finally { await session.endSession(); }
  }

  /** Task 2 calls this after persisting an allowed schedule update. */
  async handleFlightScheduleChange(flightId: string, departureAtUtc: Date, arrivalAtUtc: Date) {
    const flightObjectId = validObjectId(flightId);
    const departure = new Date(departureAtUtc);
    const arrival = new Date(arrivalAtUtc);
    if (!Number.isFinite(departure.getTime()) || !Number.isFinite(arrival.getTime()) || arrival <= departure) {
      throw new BadRequestException('Updated UTC schedule is invalid');
    }
    const session = await this.connection.startSession();
    try {
      let result: RecordValue = { flightId, updatedBookingIds: [], notifications: [] };
      await session.withTransaction(async () => {
        const bookings = await this.bookingModel.find({
          $or: [{ flightId: flightObjectId }, { 'segments.flightId': flightObjectId }],
          status: { $in: [FlightBookingStatus.PENDING_PAYMENT, FlightBookingStatus.CONFIRMED] },
        }).session(session).exec();
        const notifications: RecordValue[] = [];
        for (const booking of bookings) {
          const segment = booking.segments.find((item) => item.flightId.equals(flightObjectId));
          if (!segment) continue;
          segment.departureAtUtc = departure;
          segment.arrivalAtUtc = arrival;
          booking.finalArrivalAtUtc = new Date(Math.max(...booking.segments.map((item) => item.arrivalAtUtc.getTime())));
          await booking.save({ session });
          if (booking.status === FlightBookingStatus.CONFIRMED) notifications.push({
            userId: booking.userId.toString(),
            bookingId: booking._id.toString(),
            bookingReference: booking.bookingReference,
            flightId,
            departureAtUtc: departure,
            arrivalAtUtc: arrival,
            type: 'flight_schedule_changed',
          });
        }
        result = { flightId, updatedBookingIds: bookings.map((booking) => booking._id.toString()), notifications };
      });
      return result;
    } finally { await session.endSession(); }
  }

  /** Task 2 must enforce moderator-to-airline ownership before calling this method. */
  async listForFlight(flightId: string, page = 1) {
    const pageNumber = Math.max(1, Number(page) || 1);
    const flightObjectId = validObjectId(flightId);
    const filter = {
      $or: [{ flightId: flightObjectId }, { 'segments.flightId': flightObjectId }],
      status: { $in: [FlightBookingStatus.CONFIRMED, FlightBookingStatus.CANCELLED] },
    };
    const [flight, total, pageBookings] = await Promise.all([
      this.flightById(flightId),
      this.bookingModel.countDocuments(filter),
      this.bookingModel.find(filter).sort({ createdAt: -1 }).skip((pageNumber - 1) * 10).limit(10).lean().exec(),
    ]);
    const bookings = (pageBookings as unknown as RecordValue[]).map((booking) => {
      const segment = booking.segments.find((item: RecordValue) => String(item.flightId) === flightId) ?? booking.segments[0];
      const passengers = booking.passengers ?? [];
      return {
        _id: booking._id,
        bookingReference: booking.bookingReference,
        flightId,
        cabinCategory: segment.cabinCategory,
        seats: passengers.filter((passenger: RecordValue) => passenger.passengerType !== FlightPassengerType.INFANT).length,
        passengerNames: passengers.map((passenger: RecordValue) => `${passenger.firstName} ${passenger.lastName}`),
        status: booking.status,
      };
    });
    const availabilityByCabin = await Promise.all((Array.isArray(flight.cabins) ? flight.cabins : []).map(async (cabin: RecordValue) => {
      const cabinCategory = String(cabin.category);
      const now = new Date();
      const [booked, held] = await Promise.all([
        this.claimModel.countDocuments({ flightId: flightObjectId, cabinClass: cabinCategory, state: 'booked' }),
        this.claimModel.countDocuments({ flightId: flightObjectId, cabinClass: cabinCategory, state: 'held', holdExpiresAt: { $gt: now } }),
      ]);
      const capacity = Number(cabin.totalSeats);
      return { flightId, cabinCategory, capacity, booked, held, available: Math.max(0, capacity - booked - held) };
    }));
    return { bookings, availabilityByCabin, pagination: { page: pageNumber, pageSize: 10, total, pages: Math.ceil(total / 10) } };
  }

  async hasAnyBookingsForFlight(flightId: string): Promise<boolean> {
    const flightObjectId = validObjectId(flightId);
    return (await this.bookingModel.exists({
      $or: [{ flightId: flightObjectId }, { 'segments.flightId': flightObjectId }],
    })) !== null;
  }

  async exportPassengerCsv(flightId: string) {
    const flightObjectId = validObjectId(flightId);
    const bookings = await this.bookingModel.find({
      $or: [{ flightId: flightObjectId }, { 'segments.flightId': flightObjectId }],
      status: { $in: [FlightBookingStatus.CONFIRMED, FlightBookingStatus.CANCELLED] },
    }).sort({ createdAt: 1 }).lean().exec() as unknown as RecordValue[];
    const rows = [['bookingReference', 'passengerName', 'cabinCategory', 'seatCount', 'status']];
    for (const booking of bookings) {
      const segment = booking.segments.find((item: RecordValue) => String(item.flightId) === flightId) ?? booking.segments[0];
      for (const passenger of booking.passengers) rows.push([
        booking.bookingReference,
        `${passenger.firstName} ${passenger.lastName}`,
        segment.cabinCategory,
        passenger.passengerType === FlightPassengerType.INFANT ? 0 : 1,
        booking.status,
      ]);
    }
    return rows.map((row) => row.map((field) => `"${String(field ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  }

  /** Member 5 calls this only after a verified successful Stripe webhook. */
  async markRefundStatus(bookingId: string, status: FlightRefundStatus) {
    const booking = await this.bookingModel.findOneAndUpdate(
      { _id: validObjectId(bookingId), status: FlightBookingStatus.CANCELLED, refundAmount: { $gt: 0 } },
      { $set: { refundStatus: status } }, { new: true },
    ).lean().exec();
    if (!booking) throw new ConflictException('Booking is not awaiting a refund result');
    return booking;
  }

  async markRefunded(bookingId: string) { return this.markRefundStatus(bookingId, FlightRefundStatus.REFUNDED); }
}
