import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { platformCurrency, requirePlatformCurrency } from '../common/platform-currency';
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
import { randomBytes } from 'node:crypto';
import type { ClientSession, Connection } from 'mongoose';
import { Model, Types } from 'mongoose';
import { CreateHotelBookingDto } from './dto/create-hotel-booking.dto';
import { Availability } from '../hotels/schemas/availability.schema';
import {
  isOverlappingPeriod,
  isWithinBookablePeriod,
} from '../hotels/availability.utils';
import {
  HotelBooking,
  HotelBookingStatus,
  HotelRefundStatus,
  HotelRoomNightClaim,
} from './schemas/hotel-booking.schema';

const HOLD_MINUTES = 10;
const DAY_MS = 86_400_000;
const HOTEL_COLLECTION = 'hotels';
const ROOM_COLLECTION = 'rooms';
const ROOM_AVAILABILITY_COLLECTION = 'roomavailabilities';
type RecordValue = Record<string, any>;

function record(value: unknown): RecordValue { return value && typeof value === 'object' ? value as RecordValue : {}; }
function validObjectId(value: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(value)) throw new BadRequestException('Invalid MongoDB identifier');
  return new Types.ObjectId(value);
}
function dateKey(value: Date): Date { return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate())); }
function stayNights(checkIn: Date, checkOut: Date): Date[] {
  const dates: Date[] = [];
  for (let night = dateKey(checkIn); night < dateKey(checkOut); night = new Date(night.getTime() + DAY_MS)) dates.push(night);
  return dates;
}
function refundPercent(policy: RecordValue | null, daysBefore: number): number {
  if (!policy) return 0;
  const tiers = Array.isArray(policy) ? policy : Array.isArray(policy.tiers) ? policy.tiers : Array.isArray(policy.cancellationTiers) ? policy.cancellationTiers : [];
  const applicable = tiers.map(record).filter((tier) =>
    Number(tier.daysBeforeCheckIn ?? tier.daysBefore ?? tier.thresholdDays) <= daysBefore,
  ).sort((a, b) =>
    Number(b.daysBeforeCheckIn ?? b.daysBefore ?? b.thresholdDays) - Number(a.daysBeforeCheckIn ?? a.daysBefore ?? a.thresholdDays),
  )[0];
  const percentage = applicable?.refundPercentage ?? applicable?.refundPercent ?? policy.refundPercentage;
  return Number.isFinite(Number(percentage)) ? Math.max(0, Math.min(100, Number(percentage))) : 0;
}

@Injectable()
export class HotelBookingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HotelBookingsService.name);
  private sweepTimer?: NodeJS.Timeout;

  constructor(
    @InjectModel(HotelBooking.name) private readonly bookingModel: Model<HotelBooking>,
    @InjectModel(HotelRoomNightClaim.name) private readonly claimModel: Model<HotelRoomNightClaim>,
    @InjectModel(Availability.name) private readonly availabilityModel: Model<Availability>,
    @InjectConnection() private readonly connection: Connection,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    this.sweepTimer = setInterval(() => {
      void this.expireHolds().catch((error: unknown) => this.logger.error('Hotel hold sweep failed', error instanceof Error ? error.stack : undefined));
      void this.completeDepartedStays().catch((error: unknown) => this.logger.error('Hotel completion sweep failed', error instanceof Error ? error.stack : undefined));
    }, 30_000);
    this.sweepTimer.unref();
  }
  onModuleDestroy() { if (this.sweepTimer) clearInterval(this.sweepTimer); }

  private async hotelById(id: string, session?: ClientSession): Promise<RecordValue> {
    const hotel = await this.connection.collection(HOTEL_COLLECTION).findOne({ _id: validObjectId(id) }, { session });
    if (!hotel) throw new NotFoundException('Hotel was not found');
    if (session) await this.connection.collection(HOTEL_COLLECTION).updateOne({ _id: hotel._id }, { $inc: { bookingFence: 1 } }, { session });
    const value = hotel as RecordValue;
    if (value.isActive === false || value.active === false || value.status === 'inactive' || value.status === 'deactivated') {
      throw new ConflictException('This hotel is not accepting reservations');
    }
    return value;
  }

  private async roomById(id: string, hotelId: string, session?: ClientSession): Promise<RecordValue> {
    const roomId = validObjectId(id);
    let room = await this.connection.collection(ROOM_COLLECTION).findOne({ _id: roomId, hotelId: validObjectId(hotelId) }, { session }) as unknown as RecordValue | null;
    if (!room) {
      const hotel = await this.connection.collection(HOTEL_COLLECTION).findOne({ _id: validObjectId(hotelId), 'rooms._id': roomId }, { session }) as RecordValue | null;
      const embedded = Array.isArray(hotel?.rooms) ? hotel.rooms.map(record) : [];
      room = embedded.find((entry) => String(entry._id) === id) ?? null;
    }
    if (!room) throw new BadRequestException(`Room ${id} does not belong to the selected hotel`);
    const value = room as RecordValue;
    if (value.isActive === false || value.active === false || ['inactive', 'deactivated', 'maintenance'].includes(String(value.status ?? '').toLowerCase())) {
      throw new ConflictException('A selected room is not bookable');
    }
    return value;
  }

  private async isRoomBlocked(room: RecordValue, nights: Date[], session?: ClientSession): Promise<boolean> {
    const period = {
      startDate: nights[0],
      endDate: new Date(nights[nights.length - 1].getTime() + DAY_MS),
    };
    let availabilityQuery = this.availabilityModel.findOne({
      roomId: new Types.ObjectId(String(room._id)),
    });
    if (session) availabilityQuery = availabilityQuery.session(session);
    const providerAvailability = await availabilityQuery.lean().exec();
    if (
      !providerAvailability ||
      !isWithinBookablePeriod(period, providerAvailability.bookablePeriods) ||
      providerAvailability.blockedPeriods.some((blockedPeriod) =>
        isOverlappingPeriod(period, blockedPeriod),
      )
    ) {
      return true;
    }

    const blockedValues: unknown[] = [
      ...(Array.isArray(room.blockedDates) ? room.blockedDates : []),
      ...(Array.isArray(room.blockedRanges) ? room.blockedRanges : []),
      ...(Array.isArray(record(room.availability).blockedDates) ? record(room.availability).blockedDates : []),
      ...(Array.isArray(record(room.availability).blockedRanges) ? record(room.availability).blockedRanges : []),
    ];
    for (const rawValue of blockedValues) {
      if (typeof rawValue === 'string' || rawValue instanceof Date) {
        if (nights.some((night) => dateKey(new Date(rawValue)).getTime() === night.getTime())) return true;
        continue;
      }
      const value = record(rawValue);
      const single = value.date ?? value.blockedDate;
      if (single && nights.some((night) => dateKey(new Date(single)).getTime() === night.getTime())) return true;
      const start = value.startDate ?? value.start;
      const end = value.endDate ?? value.end;
      if (start && end && nights.some((night) => night >= dateKey(new Date(start)) && night < dateKey(new Date(end)))) return true;
    }

    const roomId = new Types.ObjectId(String(room._id));
    const blocked = await this.connection.collection(ROOM_AVAILABILITY_COLLECTION).findOne({
      roomId,
      $or: [
        { date: { $in: nights }, available: false },
        { date: { $in: nights }, isAvailable: false },
        { status: 'blocked', date: { $in: nights } },
        { blockedDates: { $in: nights } },
        { startDate: { $lt: new Date(nights[nights.length - 1].getTime() + DAY_MS) }, endDate: { $gt: nights[0] }, available: false },
      ],
    }, { session });
    if (blocked) return true;

    const ranges = Array.isArray(room.availability)
      ? room.availability.map(record)
      : record(room.availability).startDate || record(room.availability).from
        ? [record(room.availability)]
        : [];
    if (ranges.length) {
      return nights.some((night) => !ranges.some((range) => {
        const start = range.startDate ?? range.from;
        const end = range.endDate ?? range.to;
        const isAvailable = range.available ?? range.isAvailable ?? (range.status === 'available');
        return start && end && isAvailable && night >= dateKey(new Date(start)) && night < dateKey(new Date(end));
      }));
    }
    return false;
  }

  private async fenceAccount(userId: Types.ObjectId | string, session: ClientSession, requireActive = false) {
    const result = await this.connection.collection('users').updateOne(
      { _id: new Types.ObjectId(String(userId)), status: requireActive ? 'active' : { $ne: 'deleted' } },
      { $inc: { bookingFence: 1 } }, { session },
    );
    if (result.matchedCount !== 1) throw new ConflictException('The booking account is unavailable or deactivated');
  }

  async create(userId: string, dto: CreateHotelBookingDto) { return this.createHold(userId, dto); }

  async createHold(userId: string, dto: CreateHotelBookingDto) {
    const checkIn = new Date(dto.checkIn);
    const checkOut = new Date(dto.checkOut);
    const nights = stayNights(checkIn, checkOut);
    if (!nights.length || nights.length > 365) throw new BadRequestException('Check-out must be after check-in by no more than 365 nights');
    if (dateKey(checkIn) < dateKey(new Date())) throw new BadRequestException('Check-in cannot be in the past');
    const adultCount = dto.roomAllocations.reduce((sum, room) => sum + Number(room.adults || 0), 0);
    if (adultCount < 1) throw new BadRequestException('A reservation must include at least one adult');
    const guestCount = dto.roomAllocations.reduce((sum, room) => sum + Number(room.adults || 0) + room.childAges.length, 0);

    const session = await this.connection.startSession();
    const bookingId = new Types.ObjectId();
    const holdExpiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);
    let result: RecordValue | undefined;
    try {
      await session.withTransaction(async () => {
        await this.fenceAccount(userId, session, true);
        const hotel = await this.hotelById(dto.hotelId, session);
        const roomIds = dto.roomAllocations.map((allocation) => validObjectId(allocation.roomId));
        const rooms = await Promise.all(dto.roomAllocations.map((allocation) => this.roomById(allocation.roomId, dto.hotelId, session)));
        const allocations: RecordValue[] = [];
        const snapshots: RecordValue[] = [];
        const currency = platformCurrency();
        let totalPrice = 0;

        for (let index = 0; index < rooms.length; index++) {
          const room = rooms[index];
          const allocation = dto.roomAllocations[index];
          const occupancy = Number(room.maxOccupancy ?? room.maximumOccupancy ?? room.capacity ?? 0);
          if (!Number.isInteger(occupancy) || occupancy < 1) throw new ConflictException('Room maximum occupancy is not configured');
          if (allocation.adults + allocation.childAges.length > occupancy) throw new BadRequestException(`Guests exceed the occupancy of room ${allocation.roomId}`);
          if (await this.isRoomBlocked(room, nights, session)) throw new ConflictException(`Room ${allocation.roomId} is blocked for part of the selected stay`);
          const roomPrice = Number(room.pricePerNight ?? room.nightlyPrice ?? room.price);
          requirePlatformCurrency(String(room.currency ?? hotel.currency ?? currency));
          if (!Number.isFinite(roomPrice) || roomPrice <= 0) throw new ConflictException('Room price is not configured');
          const subtotal = roomPrice * nights.length;
          totalPrice += subtotal;
          allocations.push({ roomId: roomIds[index], adults: allocation.adults, childAges: allocation.childAges });
          snapshots.push({ roomId: roomIds[index], roomName: room.roomName ?? room.name ?? room.roomNumber ?? null, pricePerNight: roomPrice, nights: nights.length, subtotal });
        }

        await this.claimModel.deleteMany({ roomId: { $in: roomIds }, night: { $in: nights }, state: 'held', holdExpiresAt: { $lte: new Date() } }, { session });
        const conflictingClaims = await this.claimModel.find({
          roomId: { $in: roomIds }, night: { $in: nights },
          $or: [{ state: 'booked' }, { state: 'held', holdExpiresAt: { $gt: new Date() } }],
        }).session(session).select('roomId night').lean().exec();
        if (conflictingClaims.length) throw new ConflictException('At least one selected room-night is already reserved or held');

        const hotelPolicy = record(hotel.policy);
        const policy = hotelPolicy.cancellationTiers ?? hotel.cancellationPolicy ?? record(hotel.policies).cancellationPolicy ?? null;
        const checkInOut = {
          checkInTime: hotelPolicy.checkInTime ?? hotel.checkInTime ?? hotel.checkIn ?? null,
          checkOutTime: hotelPolicy.checkOutTime ?? hotel.checkOutTime ?? hotel.checkOut ?? null,
        };
        const booking = new this.bookingModel({
          _id: bookingId,
          userId: validObjectId(userId),
          hotelId: validObjectId(dto.hotelId),
          hotelName: hotel.name ?? hotel.hotelName ?? record(hotel.profile).name ?? null,
          roomIds,
          roomAllocations: allocations,
          checkIn: dateKey(checkIn),
          checkOut: dateKey(checkOut),
          guests: guestCount,
          nights: nights.length,
          totalPrice: Math.round(totalPrice * 100) / 100,
          currency,
          priceSnapshots: snapshots,
          cancellationPolicySnapshot: policy
            ? Array.isArray(policy)
              ? { cancellationTiers: policy }
              : record(policy)
            : null,
          checkInOutSnapshot: checkInOut,
          bookingReference: `HT-${randomBytes(6).toString('hex').toUpperCase()}`,
          status: HotelBookingStatus.PENDING_PAYMENT,
          holdExpiresAt,
          policiesAcceptedAt: null,
        });
        await booking.save({ session });
        const claims = roomIds.flatMap((roomId) => nights.map((night) => ({ hotelId: validObjectId(dto.hotelId), roomId, night, bookingId, holdExpiresAt, state: 'held' as const })));
        await this.claimModel.insertMany(claims, { session, ordered: true });
        result = booking.toObject() as RecordValue;
      });
      return result;
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) throw new ConflictException('A selected room was reserved concurrently; no rooms were held');
      throw error;
    } finally { await session.endSession(); }
  }

  async availability(roomId: string, from: string, to: string) {
    const nights = stayNights(new Date(from), new Date(to));
    if (!nights.length || nights.length > 365) throw new BadRequestException('End date must follow start date');
    let room = await this.connection.collection(ROOM_COLLECTION).findOne({ _id: validObjectId(roomId) }) as unknown as RecordValue | null;
    if (!room) {
      const hotel = await this.connection.collection(HOTEL_COLLECTION).findOne({ 'rooms._id': validObjectId(roomId) }) as RecordValue | null;
      room = Array.isArray(hotel?.rooms) ? hotel.rooms.map(record).find((item: RecordValue) => String(item._id) === roomId) ?? null : null;
    }
    if (!room) throw new NotFoundException('Room was not found');
    const blocked = await this.isRoomBlocked(room, nights);
    const claims = await this.claimModel.find({
      roomId: validObjectId(roomId), night: { $in: nights },
      $or: [{ state: 'booked' }, { state: 'held', holdExpiresAt: { $gt: new Date() } }],
    }).distinct('night').exec();
    return { roomId, available: !blocked && claims.length === 0, blocked, reservedNights: claims };
  }

  async recordPolicyAcceptance(userId: string, bookingId: string) {
    const booking = await this.bookingModel.findOneAndUpdate(
      { _id: validObjectId(bookingId), userId: validObjectId(userId), status: HotelBookingStatus.PENDING_PAYMENT, holdExpiresAt: { $gt: new Date() } },
      { $set: { policiesAcceptedAt: new Date() } }, { new: true },
    ).lean().exec();
    if (!booking) throw new ConflictException('Only an active pending reservation can record policy acceptance');
    return booking;
  }

  /** Member 5 calls this only after a verified successful Stripe webhook. */
  async confirmPayment(bookingId: string, paymentId: string) {
    const session = await this.connection.startSession();
    try {
      let result: RecordValue | null = null;
      await session.withTransaction(async () => {
        const booking = await this.bookingModel.findById(validObjectId(bookingId)).session(session).exec();
        if (!booking) throw new NotFoundException('Hotel reservation was not found');
        if (booking.status === HotelBookingStatus.CONFIRMED && booking.paymentId === paymentId) { result = booking.toObject() as RecordValue; return; }
        if (booking.status !== HotelBookingStatus.PENDING_PAYMENT || !booking.holdExpiresAt || booking.holdExpiresAt <= new Date()) {
          throw new ConflictException('Payment cannot confirm an expired or non-pending reservation');
        }
        await this.fenceAccount(booking.userId, session);
        if (!booking.policiesAcceptedAt) throw new ConflictException('Hotel policies must be accepted before payment');
        await this.hotelById(booking.hotelId.toString(), session);
        const expectedRoomNightClaims = booking.nights * booking.roomIds.length;
        const activeRoomNightClaims = await this.claimModel.countDocuments({
          bookingId: booking._id,
          state: 'held',
          holdExpiresAt: { $gt: new Date() },
        }).session(session);
        if (activeRoomNightClaims !== expectedRoomNightClaims) {
          throw new ConflictException('The active room hold is incomplete; payment cannot confirm this reservation');
        }
        booking.status = HotelBookingStatus.CONFIRMED;
        booking.paymentId = paymentId;
        booking.holdExpiresAt = null;
        await booking.save({ session });
        await this.claimModel.updateMany({ bookingId: booking._id }, { $set: { state: 'booked', holdExpiresAt: null } }, { session });
        result = booking.toObject() as RecordValue;
      });
      return result;
    } finally { await session.endSession(); }
  }

  async expireHolds(userId?: string) {
    const stale = await this.bookingModel.find({ ...(userId ? { userId: validObjectId(userId) } : {}), status: HotelBookingStatus.PENDING_PAYMENT, holdExpiresAt: { $lte: new Date() } }).select('_id').lean().exec();
    const expiredReservationIds: string[] = [];
    for (const item of stale) {
      const session = await this.connection.startSession();
      try {
        const expiredId = await session.withTransaction(async () => {
          const expired = await this.bookingModel.findOneAndUpdate(
            { _id: item._id, status: HotelBookingStatus.PENDING_PAYMENT, holdExpiresAt: { $lte: new Date() } },
            { $set: { status: HotelBookingStatus.EXPIRED, holdExpiresAt: null } }, { new: true, session },
          ).select('_id').lean().exec();
          if (expired) {
            await this.claimModel.deleteMany({ bookingId: expired._id }, { session });
            return String(expired._id);
          }
        });
        if (expiredId) expiredReservationIds.push(expiredId);
      } finally { await session.endSession(); }
    }
    return { expiredReservationIds };
  }

  private async completeDepartedStays() {
    const now = new Date();
    await this.bookingModel.updateMany(
      { status: HotelBookingStatus.CONFIRMED, checkOut: { $lt: dateKey(now) } },
      { $set: { status: HotelBookingStatus.COMPLETED, completedAt: now } },
    );
  }

  private async refreshUserBookings(userId: string) {
    await this.expireHolds(userId);
    await this.completeDepartedStays();
  }

  async listMine(userId: string, page = 1) {
    await this.refreshUserBookings(userId);
    const userObjectId = validObjectId(userId);
    const pageNumber = Math.max(1, Number(page) || 1);
    const total = await this.bookingModel.countDocuments({ userId: userObjectId });
    const bookings = await this.bookingModel.find({ userId: userObjectId }).sort({ createdAt: -1 }).skip((pageNumber - 1) * 10).limit(10).lean().exec() as unknown as RecordValue[];
    const groups = { upcoming: [] as RecordValue[], past: [] as RecordValue[], cancelled: [] as RecordValue[] };
    for (const booking of bookings) {
      if (booking.status === HotelBookingStatus.CANCELLED || booking.status === HotelBookingStatus.EXPIRED) groups.cancelled.push(booking);
      else if (booking.status === HotelBookingStatus.COMPLETED || new Date(booking.checkOut).getTime() < dateKey(new Date()).getTime()) groups.past.push(booking);
      else groups.upcoming.push(booking);
    }
    return { ...groups, pagination: { page: pageNumber, pageSize: 10, total, pages: Math.ceil(total / 10) } };
  }

  async getMine(userId: string, bookingId: string) {
    await this.refreshUserBookings(userId);
    const booking = await this.bookingModel.findOne({ _id: validObjectId(bookingId), userId: validObjectId(userId) }).lean().exec();
    if (!booking) throw new NotFoundException('Hotel reservation was not found');
    return booking;
  }

  async canReview(userId: string, bookingId: string) {
    await this.refreshUserBookings(userId);
    const booking = await this.bookingModel.findOne({ _id: validObjectId(bookingId), userId: validObjectId(userId), status: HotelBookingStatus.COMPLETED }).lean().exec();
    if (!booking) throw new ConflictException('Only a completed reservation can receive a review');
    return { bookingId: booking._id, hotelId: booking.hotelId, userId: booking.userId, eligible: true };
  }

  async cancellationQuote(userId: string, bookingId: string) {
    const booking = await this.bookingModel.findOne({ _id: validObjectId(bookingId), userId: validObjectId(userId) }).lean().exec() as unknown as RecordValue | null;
    if (!booking) throw new NotFoundException('Hotel reservation was not found');
    if (booking.status !== HotelBookingStatus.CONFIRMED) throw new ConflictException('Only confirmed reservations may be cancelled');
    const today = dateKey(new Date());
    const checkIn = dateKey(new Date(booking.checkIn));
    if (checkIn <= today) throw new ConflictException('A reservation cannot be cancelled on or after check-in');
    const daysBefore = Math.floor((checkIn.getTime() - today.getTime()) / DAY_MS);
    const percentage = refundPercent(record(booking.cancellationPolicySnapshot), daysBefore);
    return { bookingId, eligible: true, daysBeforeCheckIn: daysBefore, refundPercentage: percentage, refundAmount: Math.round(booking.totalPrice * percentage) / 100, currency: booking.currency };
  }

  async cancel(userId: string, bookingId: string) {
    const session = await this.connection.startSession();
    try {
      let result: RecordValue | null = null;
      await session.withTransaction(async () => {
        const booking = await this.bookingModel.findOne({ _id: validObjectId(bookingId), userId: validObjectId(userId) }).session(session).exec();
        if (!booking) throw new NotFoundException('Hotel reservation was not found');
        if (booking.status !== HotelBookingStatus.CONFIRMED) throw new ConflictException('Only confirmed reservations may be cancelled');
        const daysBefore = Math.floor((dateKey(booking.checkIn).getTime() - dateKey(new Date()).getTime()) / DAY_MS);
        if (dateKey(booking.checkIn) <= dateKey(new Date())) throw new ConflictException('A reservation cannot be cancelled on or after check-in');
        const percentage = refundPercent(record(booking.cancellationPolicySnapshot), daysBefore);
        booking.refundAmount = Math.round(booking.totalPrice * percentage) / 100;
        booking.refundStatus = booking.refundAmount > 0 ? HotelRefundStatus.PENDING : null;
        booking.status = HotelBookingStatus.CANCELLED;
        booking.cancelledAt = new Date();
        booking.cancellationReason = 'user_cancelled';
        await booking.save({ session });
        await this.claimModel.deleteMany({ bookingId: booking._id }, { session });
        await this.notifications.create(
          userId, NotificationType.BOOKING_CANCELLED, 'Hotel reservation cancelled',
          `Your hotel reservation ${booking.bookingReference} was cancelled.`,
          { bookingId: booking._id, bookingReference: booking.bookingReference },
          session,
        );
        result = {
          booking: booking.toObject(),
          refundAmount: booking.refundAmount,
          refundStatus: booking.refundStatus,
          notification: { userId: booking.userId.toString(), bookingId: booking._id.toString(), bookingReference: booking.bookingReference, type: 'hotel_booking_cancelled' },
        };
      });
      return result;
    } finally { await session.endSession(); }
  }

  /** Member 3 must enforce moderator-to-hotel ownership before calling this method. */
  async listForHotel(hotelId: string, page = 1) {
    const pageNumber = Math.max(1, Number(page) || 1);
    const filter = { hotelId: validObjectId(hotelId) };
    const [total, pageReservations] = await Promise.all([
      this.bookingModel.countDocuments(filter),
      this.bookingModel.find(filter).sort({ createdAt: -1 }).skip((pageNumber - 1) * 10).limit(10).lean().exec(),
    ]);
    const reservations = pageReservations as unknown as RecordValue[];
    const userIds = [...new Map(reservations.map((booking) => [String(booking.userId), booking.userId])).values()];
    const users = userIds.length ? await this.connection.collection('users').find({ _id: { $in: userIds } }, { projection: { firstName: 1, lastName: 1 } }).toArray() : [];
    const names = new Map(users.map((user) => [String(user._id), `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()]));
    const safeReservations = reservations.map((booking) => ({
      _id: booking._id,
      bookingReference: booking.bookingReference,
      guest: names.get(String(booking.userId)) ?? 'Traveler',
      hotelId: booking.hotelId,
      roomIds: booking.roomIds,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      guests: booking.guests,
      totalPrice: booking.totalPrice,
      currency: booking.currency,
      status: booking.status,
    }));
    return { reservations: safeReservations, pagination: { page: pageNumber, pageSize: 10, total, pages: Math.ceil(total / 10) } };
  }

  /** Member 5 calls this after the Stripe refund result is verified. */
  async markRefundStatus(bookingId: string, status: HotelRefundStatus) {
    const booking = await this.bookingModel.findOneAndUpdate(
      { _id: validObjectId(bookingId), status: HotelBookingStatus.CANCELLED, refundAmount: { $gt: 0 } },
      { $set: { refundStatus: status } }, { new: true },
    ).lean().exec();
    if (!booking) throw new ConflictException('Reservation is not awaiting a refund result');
    return booking;
  }
  async markRefunded(bookingId: string) { return this.markRefundStatus(bookingId, HotelRefundStatus.REFUNDED); }
}
