import { RefundStatus } from '../../refunds/schemas/refund.schema';
import { BookingType } from '../schemas/payment.schema';

/** What payments and refunds need to know about a flight or hotel booking. */
export interface BookingForPayment {
  id: string;
  type: BookingType;
  userId: string;
  totalAmount: number;
  currency: string;
  /** pending_payment | confirmed | completed | expired | cancelled */
  status: string;
  holdExpiresAt: Date | null;
  policiesAccepted: boolean;
  /** Provider policies shown to the user before payment (PAY-02). */
  policies: Record<string, unknown>;
  refundAmount: number;
  refundStatus: string | null;
  cancellationReason: string | null;
}

export interface BookingGateway {
  getBookingForPayment(bookingId: string): Promise<BookingForPayment | null>;
  /** Throws ConflictException unless the booking has an active hold. */
  recordPolicyAcceptance(userId: string, bookingId: string): Promise<void>;
  /** Idempotent. Throws ConflictException if the booking is no longer payable. */
  confirmPayment(bookingId: string, paymentId: string): Promise<void>;
  markRefundStatus(bookingId: string, status: RefundStatus): Promise<void>;
  /** Cancelled bookings with a positive refund that is still pending. */
  findCancelledAwaitingRefund(): Promise<BookingForPayment[]>;
}