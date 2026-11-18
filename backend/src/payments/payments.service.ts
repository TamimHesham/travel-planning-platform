import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import Stripe from 'stripe';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { RefundsService } from '../refunds/refunds.service';
import { BOOKING_GATEWAYS } from './booking-gateways.provider';
import { CreatePaymentDto } from './dto/create-payment.dto';
import {
  BookingForPayment,
  BookingGateway,
} from './interfaces/booking-gateway.interface';
import {
  BookingType,
  Payment,
  PaymentDocument,
  PaymentStatus,
} from './schemas/payment.schema';
import {
  PolicyAcceptance,
  PolicyAcceptanceDocument,
} from './schemas/policy-acceptance.schema';
import { STRIPE_CLIENT } from './stripe.provider';

// Member 4's status value for "Pending Payment"
const PENDING_PAYMENT_STATUS = 'pending_payment';
const SWEEP_INTERVAL_MS = 30_000;

@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(PolicyAcceptance.name)
    private readonly acceptanceModel: Model<PolicyAcceptanceDocument>,
    @Inject(STRIPE_CLIENT) private readonly stripe: Stripe | null,
    @Inject(BOOKING_GATEWAYS)
    private readonly gateways: Record<BookingType, BookingGateway>,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly refunds: RefundsService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.cancelStalePaymentIntents();
    }, SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------- helpers ----------

  private requireStripe(): Stripe {
    if (!this.stripe) {
      throw new ServiceUnavailableException('Payments are not configured');
    }
    return this.stripe;
  }

  private async loadOwnedBooking(
    type: BookingType,
    bookingId: string,
    userId: string,
  ): Promise<BookingForPayment> {
    const booking = await this.gateways[type].getBookingForPayment(bookingId);
    // 404 instead of 403 so other users' booking ids are not revealed
    if (!booking || booking.userId !== userId) {
      throw new NotFoundException('Booking not found');
    }
    return booking;
  }

  private isPayable(booking: BookingForPayment | null): boolean {
    return (
      !!booking &&
      booking.status === PENDING_PAYMENT_STATUS &&
      !!booking.holdExpiresAt &&
      booking.holdExpiresAt > new Date()
    );
  }

  private toMinorUnits(amount: number): number {
    return Math.round(amount * 100);
  }

  // ---------- PAY-02: policies ----------

  async getPolicies(type: BookingType, bookingId: string, userId: string) {
    const booking = await this.loadOwnedBooking(type, bookingId, userId);
    const acceptance = await this.acceptanceModel.findOne({
      bookingType: type,
      bookingId: new Types.ObjectId(bookingId),
      userId: new Types.ObjectId(userId),
    });
    return {
      policies: booking.policies,
      accepted: !!acceptance,
      acceptedAt: acceptance?.acceptedAt ?? null,
    };
  }

  async acceptPolicies(type: BookingType, bookingId: string, userId: string) {
    const booking = await this.loadOwnedBooking(type, bookingId, userId);
    if (!this.isPayable(booking)) {
      throw new ConflictException('Booking is not awaiting payment');
    }
    // The booking module requires this before it will confirm a payment
    await this.gateways[type].recordPolicyAcceptance(userId, bookingId);

    const acceptance = await this.acceptanceModel.findOneAndUpdate(
      {
        bookingType: type,
        bookingId: new Types.ObjectId(bookingId),
        userId: new Types.ObjectId(userId),
      },
      {
        $setOnInsert: {
          acceptedAt: new Date(),
          policySnapshot: booking.policies,
        },
      },
      { upsert: true, new: true },
    );
    return { accepted: true, acceptedAt: acceptance.acceptedAt };
  }

  // ---------- PAY-01: payments ----------

  async createPayment(userId: string, dto: CreatePaymentDto) {
    const stripe = this.requireStripe();
    const booking = await this.loadOwnedBooking(
      dto.bookingType,
      dto.bookingId,
      userId,
    );

    if (booking.status !== PENDING_PAYMENT_STATUS) {
      throw new ConflictException('Booking is not awaiting payment');
    }
    if (!this.isPayable(booking)) {
      throw new ConflictException('The booking hold has expired');
    }

    const accepted = await this.acceptanceModel.exists({
      bookingType: dto.bookingType,
      bookingId: new Types.ObjectId(dto.bookingId),
      userId: new Types.ObjectId(userId),
    });
    if (!accepted || !booking.policiesAccepted) {
      throw new BadRequestException(
        'You must accept the provider policies before paying',
      );
    }

    // Reuse an open payment instead of creating a duplicate
    const existing = await this.paymentModel.findOne({
      bookingType: dto.bookingType,
      bookingId: new Types.ObjectId(dto.bookingId),
      status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
    });
    if (existing) {
      return this.retryPayment(userId, existing.id);
    }

    const currency = booking.currency.toLowerCase();

    const payment = new this.paymentModel({
      userId: new Types.ObjectId(userId),
      bookingType: dto.bookingType,
      bookingId: new Types.ObjectId(dto.bookingId),
      amount: booking.totalAmount,
      currency: currency.toUpperCase(),
      stripePaymentIntentId: `pending_${new Types.ObjectId().toHexString()}`,
    });

    const intent = await stripe.paymentIntents.create({
      amount: this.toMinorUnits(booking.totalAmount),
      currency,
      automatic_payment_methods: { enabled: true },
      metadata: {
        paymentId: payment.id,
        bookingType: dto.bookingType,
        bookingId: dto.bookingId,
      },
    });

    payment.stripePaymentIntentId = intent.id;
    await payment.save();

    return {
      paymentId: payment.id,
      clientSecret: intent.client_secret,
      status: payment.status,
    };
  }

  async retryPayment(userId: string, paymentId: string) {
    const stripe = this.requireStripe();
    const payment = await this.findOwnedPayment(userId, paymentId);

    if (payment.status === PaymentStatus.SUCCEEDED) {
      throw new ConflictException('This payment already succeeded');
    }

    const booking = await this.loadOwnedBooking(
      payment.bookingType,
      payment.bookingId.toString(),
      userId,
    );
    if (!this.isPayable(booking)) {
      throw new ConflictException('The booking hold has expired');
    }

    const intent = await stripe.paymentIntents.retrieve(
      payment.stripePaymentIntentId,
    );

    if (intent.status === 'canceled') {
      const fresh = await stripe.paymentIntents.create({
        amount: this.toMinorUnits(payment.amount),
        currency: payment.currency.toLowerCase(),
        automatic_payment_methods: { enabled: true },
        metadata: {
          paymentId: payment.id,
          bookingType: payment.bookingType,
          bookingId: payment.bookingId.toString(),
        },
      });
      payment.stripePaymentIntentId = fresh.id;
      payment.status = PaymentStatus.PENDING;
      payment.failureReason = null;
      await payment.save();
      return {
        paymentId: payment.id,
        clientSecret: fresh.client_secret,
        status: payment.status,
      };
    }

    if (payment.status === PaymentStatus.FAILED) {
      payment.status = PaymentStatus.PENDING;
      payment.failureReason = null;
      await payment.save();
    }

    return {
      paymentId: payment.id,
      clientSecret: intent.client_secret,
      status: payment.status,
    };
  }

  async getPayment(userId: string, paymentId: string) {
    return this.findOwnedPayment(userId, paymentId);
  }

  private async findOwnedPayment(userId: string, paymentId: string) {
    if (!Types.ObjectId.isValid(paymentId)) {
      throw new BadRequestException('Invalid payment id');
    }
    const payment = await this.paymentModel.findOne({
      _id: paymentId,
      userId: new Types.ObjectId(userId),
    });
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    return payment;
  }

  // ---------- hold expiry ----------

  /** Cancels the PaymentIntent of every open payment whose hold is over. */
  async cancelStalePaymentIntents() {
    if (!this.stripe) return;
    try {
      const open = await this.paymentModel
        .find({
          status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
        })
        .limit(100);
      for (const payment of open) {
        const booking = await this.gateways[
          payment.bookingType
        ].getBookingForPayment(payment.bookingId.toString());
        if (!this.isPayable(booking)) {
          await this.cancelPaymentIntent(
            payment.bookingType,
            payment.bookingId.toString(),
          );
        }
      }
    } catch (err) {
      this.logger.warn(`Hold-expiry sweep failed: ${(err as Error).message}`);
    }
  }

  async cancelPaymentIntent(type: BookingType, bookingId: string) {
    const stripe = this.stripe;
    if (!stripe) return;

    const payments = await this.paymentModel.find({
      bookingType: type,
      bookingId: new Types.ObjectId(bookingId),
      status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
    });

    for (const payment of payments) {
      try {
        await stripe.paymentIntents.cancel(payment.stripePaymentIntentId);
      } catch (err) {
        try {
          const intent = await stripe.paymentIntents.retrieve(
            payment.stripePaymentIntentId,
          );
          // Already paid: the webhook decides what happens next
          if (intent.status === 'succeeded') continue;
        } catch {
          // Could not check the intent: fall through and mark it cancelled
        }
        this.logger.warn(`Could not cancel intent: ${(err as Error).message}`);
      }
      payment.status = PaymentStatus.CANCELLED;
      await payment.save();
    }
  }

  // ---------- Stripe webhook ----------

  async handleWebhook(rawBody: Buffer, signature: string) {
    const stripe = this.requireStripe();
    const secret = this.config.get<string>('STRIPE_WEBHOOK_SECRET');
    if (!secret) {
      throw new ServiceUnavailableException('Webhook secret is not configured');
    }

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, secret);
    } catch {
      throw new BadRequestException('Invalid webhook signature');
    }

    if (event.type === 'payment_intent.succeeded') {
      await this.onPaymentSucceeded(event.data.object);
    } else if (event.type === 'payment_intent.payment_failed') {
      await this.onPaymentFailed(event.data.object);
    }

    return { received: true };
  }

  private async onPaymentSucceeded(intent: Stripe.PaymentIntent) {
    const payment = await this.paymentModel.findOne({
      stripePaymentIntentId: intent.id,
    });
    if (!payment) {
      this.logger.warn(`Succeeded intent ${intent.id} has no payment record`);
      return;
    }

    const alreadyRecorded = payment.status === PaymentStatus.SUCCEEDED;

    try {
      // Idempotent: safe when Stripe retries the webhook
      await this.gateways[payment.bookingType].confirmPayment(
        payment.bookingId.toString(),
        payment.id,
      );
    } catch (err) {
      if (err instanceof ConflictException) {
        // Paid after the hold expired or the booking was cancelled
        if (!alreadyRecorded) {
          payment.status = PaymentStatus.SUCCEEDED;
          await payment.save();
        }
        this.logger.warn(
          `Payment ${payment.id} arrived for a non-payable booking. Refunding in full.`,
        );
        await this.refunds.refundPaymentInFull(payment.id);
        return;
      }
      throw err; // other errors: let Stripe retry the webhook
    }

    if (!alreadyRecorded) {
      payment.status = PaymentStatus.SUCCEEDED;
      payment.failureReason = null;
      await payment.save();

      await this.notifications.create(
        payment.userId,
        NotificationType.BOOKING_CONFIRMED,
        'Booking confirmed',
        `Your payment of ${payment.amount} ${payment.currency} was received and your booking is confirmed.`,
        {
          bookingId: payment.bookingId,
          bookingType: payment.bookingType,
          paymentId: payment.id,
        },
      );
    }
  }

  private async onPaymentFailed(intent: Stripe.PaymentIntent) {
    const payment = await this.paymentModel.findOne({
      stripePaymentIntentId: intent.id,
    });
    if (!payment || payment.status === PaymentStatus.SUCCEEDED) return;

    payment.status = PaymentStatus.FAILED;
    payment.failureReason =
      intent.last_payment_error?.message ?? 'Payment failed';
    await payment.save();

    await this.notifications.create(
      payment.userId,
      NotificationType.PAYMENT_FAILED,
      'Payment failed',
      'Your payment did not go through. You can retry before your booking hold expires.',
      { bookingId: payment.bookingId, bookingType: payment.bookingType },
    );
  }
}