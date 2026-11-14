import { CancellationTier } from '../../refunds/utils/refund-calculator';
import { BookingType } from '../schemas/payment.schema';

/** What payments needs to know about a booking (flight or hotel). */
export interface BookingForPayment {
  id: string;
  type: BookingType;
  userId: string;
  totalAmount: number;
  currency: string;
  // Member 4's status value for "Pending Payment" is compared in the service
  status: string;
  holdExpiresAt: Date | null;
  // Departure date (flight) or check-in date (hotel), used for refund tiers
  refundReferenceDate: Date;
  cancellationTiers: CancellationTier[];
  // Provider policies shown to the user before payment (PAY-02)
  policies: Record<string, unknown>;
}

export interface RefundInfo {
  refundId: string;
  amount: number;
  status: 'pending' | 'refunded' | 'failed';
}

/**
 * Implemented by Member 4 (FlightBookingsService, HotelBookingsService).
 * Payments depends only on this interface.
 */
export interface BookingGateway {
  getBookingForPayment(bookingId: string): Promise<BookingForPayment>;
  /** Idempotent. Throws ConflictException if the booking is no longer payable. */
  confirmPayment(bookingId: string, paymentId: string): Promise<void>;
  /** Idempotent. Called whenever a refund's status changes. */
  markRefunded(bookingId: string, info: RefundInfo): Promise<void>;
}
