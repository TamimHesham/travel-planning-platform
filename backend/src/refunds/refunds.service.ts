import { toStripeAmount } from '../payments/stripe-amount';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import Stripe from 'stripe';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { BOOKING_GATEWAYS } from '../payments/booking-gateways.provider';
import {
  BookingForPayment,
  BookingGateway,
} from '../payments/interfaces/booking-gateway.interface';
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

const SWEEP_INTERVAL_MS = 20_000;

@Injectable()
export class RefundsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RefundsService.name);
  private timer?: NodeJS.Timeout;
  private readonly inFlight = new Set<string>();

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

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.sweep();
    }, SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * Cancelled bookings (user or provider) carry the refund amount worked out
   * by the booking module. This turns each one into a Stripe refund.
   */
  async sweep() {
    try {
      for (const type of Object.values(BookingType)) {
        const bookings = await this.gateways[type].findCancelledAwaitingRefund();
        for (const booking of bookings) {
          await this.processBooking(type, booking).catch((err: Error) =>
            this.logger.warn(`Refund for ${booking.id} failed: ${err.message}`),
          );
        }
      }
    } catch (err) {
      this.logger.warn(`Refund sweep failed: ${(err as Error).message}`);
    }
  }

  /** Returns the booking's refund, creating it first if it is due. */
  async processBooking(
    type: BookingType,
    booking: BookingForPayment,
  ): Promise<RefundDocument | null> {
    const bookingObjectId = new Types.ObjectId(booking.id);

    const existing = await this.refundModel.findOne({
      bookingType: type,
      bookingId: bookingObjectId,
    });
    if (existing) {
      await this.reconcile(existing, booking);
      return existing;
    }

    if (
      booking.status !== 'cancelled' ||
      booking.refundStatus !== RefundStatus.PENDING ||
      booking.refundAmount <= 0
    ) {
      return null;
    }

    const key = `${type}:${booking.id}`;
    if (this.inFlight.has(key)) return null;
    this.inFlight.add(key);
    try {
      const payment = await this.paymentModel.findOne({
        bookingType: type,
        bookingId: bookingObjectId,
        status: PaymentStatus.SUCCEEDED,
      });
      if (!payment) {
        this.logger.warn(`Booking ${booking.id} has no successful payment`);
        return null;
      }

      const amount = Math.min(booking.refundAmount, payment.amount);
      const percentage =
        payment.amount > 0
          ? Math.round((amount / payment.amount) * 10000) / 100
          : 0;
      const reason =
        booking.cancellationReason === 'user_cancelled'
          ? RefundReason.USER_CANCELLATION
          : RefundReason.PROVIDER_CANCELLATION;

      return await this.createStripeRefund(
        payment,
        amount,
        percentage,
        reason,
        true,
      );
    } finally {
      this.inFlight.delete(key);
    }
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
      payment.amount,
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

  /** Refund status for a booking; creates it right away if it is due. */
  async getRefundForBooking(
    userId: string,
    type: BookingType,
    bookingId: string,
  ) {
    const booking = await this.gateways[type].getBookingForPayment(bookingId);
    if (!booking || booking.userId !== userId) {
      throw new NotFoundException('Booking not found');
    }
    const refund = await this.processBooking(type, booking);
    if (!refund) {
      throw new NotFoundException('No refund exists for this booking');
    }
    return refund;
  }

  // ---------- internals ----------

  private async createStripeRefund(
    payment: PaymentDocument,
    amount: number,
    percentage: number,
    reason: RefundReason,
    informBooking: boolean,
  ): Promise<RefundDocument | null> {
    // PAY-03: only a positive refund amount creates a refund
    if (amount <= 0) return null;

    if (!this.stripe) {
      throw new ServiceUnavailableException('Payments are not configured');
    }

    const refund = new this.refundModel({
      _id: payment._id,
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
          amount: toStripeAmount(amount, payment.currency),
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
    try {
      await refund.save();
    } catch (error) {
      if (typeof error === 'object' && error && 'code' in error && error.code === 11000) {
        return this.refundModel.findById(refund._id);
      }
      throw error;
    }

    if (informBooking) {
      await this.gateways[payment.bookingType].markRefundStatus(
        payment.bookingId.toString(),
        refund.status,
      );
    }

    await this.notifyRefund(refund);
    return refund;
  }

  /** Keeps the booking and the refund record in step with each other. */
  private async reconcile(refund: RefundDocument, booking: BookingForPayment) {
    if (refund.status === RefundStatus.PENDING) {
      await this.syncPendingRefund(refund);
      return;
    }
    if (booking.refundStatus === RefundStatus.PENDING) {
      await this.gateways[refund.bookingType].markRefundStatus(
        booking.id,
        refund.status,
      );
    }
  }

  /** Pending refunds are checked against Stripe. */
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
        const gateway = this.gateways[refund.bookingType];
        const booking = await gateway.getBookingForPayment(refund.bookingId.toString());
        if (booking?.status === 'cancelled' && booking.refundStatus === RefundStatus.PENDING) {
          await gateway.markRefundStatus(refund.bookingId.toString(), status);
        }
        await this.notifyRefund(refund);
      }
    } catch (err) {
      this.logger.warn(`Could not sync refund: ${(err as Error).message}`);
    }
  }

  private async notifyRefund(refund: RefundDocument) {
    await this.notifications.create(
      refund.userId,
      NotificationType.REFUND_UPDATE,
      'Refund update',
      `Your refund of ${refund.amount} ${refund.currency} is ${refund.status}.`,
      { refundId: refund.id, bookingId: refund.bookingId },
    );
  }

  private mapStatus(status: string | null | undefined): RefundStatus {
    if (status === 'succeeded') return RefundStatus.REFUNDED;
    if (status === 'failed' || status === 'canceled') {
      return RefundStatus.FAILED;
    }
    return RefundStatus.PENDING;
  }
}