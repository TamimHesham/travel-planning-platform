import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import {
  FlightBooking,
  FlightBookingDocument,
  FlightBookingStatus,
  FlightRefundStatus,
} from '../flight-bookings/schemas/flight-booking.schema';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import {
  HotelBooking,
  HotelBookingDocument,
  HotelBookingStatus,
  HotelRefundStatus,
} from '../hotel-bookings/schemas/hotel-booking.schema';
import { RefundStatus } from '../refunds/schemas/refund.schema';
import {
  BookingForPayment,
  BookingGateway,
} from './interfaces/booking-gateway.interface';
import { BookingType } from './schemas/payment.schema';

export const BOOKING_GATEWAYS = 'BOOKING_GATEWAYS';

/** The fields of Member 4's booking documents that payments reads. */
interface BookingRow {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  totalPrice: number;
  currency: string;
  status: string;
  holdExpiresAt?: Date | null;
  policiesAcceptedAt?: Date | null;
  refundAmount?: number;
  refundStatus?: string | null;
  cancellationReason?: string | null;
  segments?: Array<{
    flightNumber?: string;
    cancellationPolicySnapshot?: unknown;
    baggageSnapshot?: unknown;
  }>;
  cancellationPolicySnapshot?: unknown;
  checkInOutSnapshot?: unknown;
}

const flightPolicies = (row: BookingRow): Record<string, unknown> => ({
  segments: (row.segments ?? []).map((segment) => ({
    flightNumber: segment.flightNumber,
    cancellationPolicy: segment.cancellationPolicySnapshot,
    baggage: segment.baggageSnapshot,
  })),
});

const hotelPolicies = (row: BookingRow): Record<string, unknown> => ({
  cancellationPolicy: row.cancellationPolicySnapshot,
  checkInOut: row.checkInOutSnapshot,
});

function toBooking(
  type: BookingType,
  row: BookingRow,
  policies: Record<string, unknown>,
): BookingForPayment {
  return {
    id: row._id.toString(),
    type,
    userId: row.userId.toString(),
    totalAmount: row.totalPrice,
    currency: row.currency,
    status: row.status,
    holdExpiresAt: row.holdExpiresAt ?? null,
    policiesAccepted: !!row.policiesAcceptedAt,
    policies,
    refundAmount: row.refundAmount ?? 0,
    refundStatus: row.refundStatus ?? null,
    cancellationReason: row.cancellationReason ?? null,
  };
}

interface GatewayParts {
  type: BookingType;
  policiesOf: (row: BookingRow) => Record<string, unknown>;
  load: (id: string) => Promise<BookingRow | null>;
  loadAwaitingRefund: () => Promise<BookingRow[]>;
  record: (userId: string, bookingId: string) => Promise<unknown>;
  confirm: (bookingId: string, paymentId: string) => Promise<unknown>;
  markRefund: (bookingId: string, status: RefundStatus) => Promise<unknown>;
}

function buildGateway(parts: GatewayParts): BookingGateway {
  const map = (row: BookingRow) =>
    toBooking(parts.type, row, parts.policiesOf(row));

  return {
    async getBookingForPayment(bookingId) {
      const row = await parts.load(bookingId);
      return row ? map(row) : null;
    },
    async recordPolicyAcceptance(userId, bookingId) {
      await parts.record(userId, bookingId);
    },
    async confirmPayment(bookingId, paymentId) {
      await parts.confirm(bookingId, paymentId);
    },
    async markRefundStatus(bookingId, status) {
      await parts.markRefund(bookingId, status);
    },
    async findCancelledAwaitingRefund() {
      const rows = await parts.loadAwaitingRefund();
      return rows.map(map);
    },
  };
}

/** Connects payments to Member 4's flight and hotel booking services. */
export const bookingGatewaysProvider = {
  provide: BOOKING_GATEWAYS,
  inject: [
    FlightBookingsService,
    HotelBookingsService,
    getModelToken(FlightBooking.name),
    getModelToken(HotelBooking.name),
  ],
  useFactory: (
    flights: FlightBookingsService,
    hotels: HotelBookingsService,
    flightModel: Model<FlightBookingDocument>,
    hotelModel: Model<HotelBookingDocument>,
  ): Record<BookingType, BookingGateway> => ({
    [BookingType.FLIGHT]: buildGateway({
      type: BookingType.FLIGHT,
      policiesOf: flightPolicies,
      load: async (id) =>
        (await flightModel.findById(id).lean().exec()) as unknown as BookingRow | null,
      loadAwaitingRefund: async () =>
        (await flightModel
          .find({
            status: FlightBookingStatus.CANCELLED,
            refundStatus: FlightRefundStatus.PENDING,
            refundAmount: { $gt: 0 },
          })
          .limit(50)
          .lean()
          .exec()) as unknown as BookingRow[],
      record: (userId, bookingId) => flights.recordPolicyAcceptance(userId, bookingId),
      confirm: (bookingId, paymentId) => flights.confirmPayment(bookingId, paymentId),
      markRefund: (bookingId, status) =>
        flights.markRefundStatus(bookingId, status as unknown as FlightRefundStatus),
    }),
    [BookingType.HOTEL]: buildGateway({
      type: BookingType.HOTEL,
      policiesOf: hotelPolicies,
      load: async (id) =>
        (await hotelModel.findById(id).lean().exec()) as unknown as BookingRow | null,
      loadAwaitingRefund: async () =>
        (await hotelModel
          .find({
            status: HotelBookingStatus.CANCELLED,
            refundStatus: HotelRefundStatus.PENDING,
            refundAmount: { $gt: 0 },
          })
          .limit(50)
          .lean()
          .exec()) as unknown as BookingRow[],
      record: (userId, bookingId) => hotels.recordPolicyAcceptance(userId, bookingId),
      confirm: (bookingId, paymentId) => hotels.confirmPayment(bookingId, paymentId),
      markRefund: (bookingId, status) =>
        hotels.markRefundStatus(bookingId, status as unknown as HotelRefundStatus),
    }),
  }),
};