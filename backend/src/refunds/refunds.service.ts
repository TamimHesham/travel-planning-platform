import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import Stripe from 'stripe';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { BOOKING_GATEWAYS } from '../payments/booking-gateways.provider';
import { BookingGateway } from '../payments/interfaces/booking-gateway.interface';
import {
  BookingType,
  Payment,
  PaymentDocument,
  PaymentStatus,
} from '../payments/schemas/payment.schema';
import { STRIPE_CLIENT } from '../payments/stripe.provider';
import {
  Refund,
  RefundDocument,
  RefundReason,
  RefundStatus,
} from './schemas/refund.schema';
import { calculateRefund, daysUntil } from './utils/refund-calculator';

@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    @InjectModel(Refund.name)
    private readonly refundModel: Model<RefundDocument>,
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @Inject(STRIPE_CLIENT) private readonly stripe: Stripe | null,
    @Inject(BOOKING_GATEWAYS)
    private readonly gateways: Record<BookingType, BookingGateway>,
    private readonly notifications: NotificationsService,
  ) {}

  /** Shown to the user before they confirm a cancellation (FLT-26, HTL-21). */
  async previewRefund(type: BookingType, bookingId: string, userId: string) {
    const booking = await this.gateways[type].getBookingForPayment(bookingId);
    if (!booking || booking.userId !== userId) {
      throw new NotFoundException('Booking not found');
    }
    const payment = await this.findSucceededPayment(type, bookingId);
    const { percentage, amount } = calculateRefund(
      booking.cancellationTiers,
      daysUntil(booking.refundReferenceDate),
      payment.amount,
    );
    return { percentage, amount, currency: payment.currency };
  }

  /**
   * Called by Member 4 AFTER the booking is set to Cancelled.
   * User cancellations use the provider's tiers; provider cancellations
   * pay 100%. Idempotent: a booking is refunded at most once.
   */
  async issueRefund(
    type: BookingType,
    bookingId: string,
    reason: RefundReason,
  ): Promise<RefundDocument | null> {
    const existing = await this.refundModel.findOne({
      bookingType: type,
      bookingId: new Types.ObjectId(bookingId),
    });
    if (existing) return existing;

    const payment = await this.findSucceededPayment(type, bookingId);

    let percentage = 100;
    if (reason === RefundReason.USER_CANCELLATION) {
      const booking = await this.gateways[type].getBookingForPayment(bookingId);
      percentage = calculateRefund(
        booking.cancellationTiers,
        daysUntil(booking.refundReferenceDate),
        payment.amount,
      ).percentage;
    }

    return this.createStripeRefund(payment, percentage, reason, true);
  }

  /** Payment arrived after the hold expired or the booking was cancelled. */
  async refundPaymentInFull(paymentId: string): Promise<RefundDocument | null> {
    const payment = await this.paymentModel.findById(paymentId);
    if (!payment) return null;

    const existing = await this.refundModel.findOne({
      paymentId: payment._id,
    });
    if (existing) return existing;

    return this.createStripeRefund(
      payment,
      100,
      RefundReason.PROVIDER_CANCELLATION,
      false,
    );
  }

  async getRefund(userId: string, refundId: string) {
    if (!Types.ObjectId.isValid(refundId)) {
      throw new BadRequestException('Invalid refund id');
    }
    const refund = await this.refundModel.findOne({
      _id: refundId,
      userId: new Types.ObjectId(userId),
    });
    if (!refund) {
      throw new NotFoundException('Refund not found');
    }
    await this.syncPendingRefund(refund);
    return refund;
  }

  // ---------- internals ----------

  private async findSucceededPayment(type: BookingType, bookingId: string) {
    const payment = await this.paymentModel.findOne({
      bookingType: type,
      bookingId: new Types.ObjectId(bookingId),
      status: PaymentStatus.SUCCEEDED,
    });
    if (!payment) {
      throw new NotFoundException('No successful payment found for this booking');
    }
    return payment;
  }

  private async createStripeRefund(
    payment: PaymentDocument,
    percentage: number,
    reason: RefundReason,
    informBooking: boolean,
  ): Promise<RefundDocument | null> {
    const amount = Math.round(payment.amount * percentage) / 100;
    // PAY-03: only cancellations with a positive refund create a refund
    if (amount <= 0) return null;

    if (!this.stripe) {
      throw new ServiceUnavailableException('Payments are not configured');
    }

    const refund = new this.refundModel({
      userId: payment.userId,
      paymentId: payment._id,
      bookingType: payment.bookingType,
      bookingId: payment.bookingId,
      amount,
      currency: payment.currency,
      percentage,
      reason,
      status: RefundStatus.PENDING,
    });

    try {
      const stripeRefund = await this.stripe.refunds.create(
        {
          payment_intent: payment.stripePaymentIntentId,
          amount: Math.round(amount * 100),
          metadata: { bookingId: payment.bookingId.toString() },
        },
        { idempotencyKey: `refund_${payment.id}` },
      );
      refund.stripeRefundId = stripeRefund.id;
      refund.status = this.mapStatus(stripeRefund.status);
    } catch (err) {
      this.logger.error(`Stripe refund failed: ${(err as Error).message}`);
      refund.status = RefundStatus.FAILED;
    }
    await refund.save();

    if (informBooking) {
      await this.gateways[payment.bookingType].markRefunded(
        payment.bookingId.toString(),
        {
          refundId: refund.id,
          amount: refund.amount,
          status: refund.status,
        },
      );
    }

    await this.notifications.create(
      payment.userId,
      NotificationType.REFUND_UPDATE,
      'Refund update',
      `Your refund of ${refund.amount} ${refund.currency} is ${refund.status}.`,
      { refundId: refund.id, bookingId: payment.bookingId },
    );

    return refund;
  }

  /** Pending refunds are checked against Stripe when the user views them. */
  private async syncPendingRefund(refund: RefundDocument) {
    if (
      refund.status !== RefundStatus.PENDING ||
      !refund.stripeRefundId ||
      !this.stripe
    ) {
      return;
    }
    try {
      const stripeRefund = await this.stripe.refunds.retrieve(
        refund.stripeRefundId,
      );
      const status = this.mapStatus(stripeRefund.status);
      if (status !== refund.status) {
        refund.status = status;
        await refund.save();
        await this.gateways[refund.bookingType].markRefunded(
          refund.bookingId.toString(),
          { refundId: refund.id, amount: refund.amount, status },
        );
        await this.notifications.create(
          refund.userId,
          NotificationType.REFUND_UPDATE,
          'Refund update',
          `Your refund of ${refund.amount} ${refund.currency} is ${status}.`,
          { refundId: refund.id, bookingId: refund.bookingId },
        );
      }
    } catch (err) {
      this.logger.warn(`Could not sync refund: ${(err as Error).message}`);
    }
  }

  private mapStatus(status: string | null): RefundStatus {
    if (status === 'succeeded') return RefundStatus.REFUNDED;
    if (status === 'failed' || status === 'canceled') {
      return RefundStatus.FAILED;
    }
    return RefundStatus.PENDING;
  }
}