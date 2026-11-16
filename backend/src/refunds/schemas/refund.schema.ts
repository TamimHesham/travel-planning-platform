import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BookingType } from '../../payments/schemas/payment.schema';

export enum RefundStatus {
  PENDING = 'pending',
  REFUNDED = 'refunded',
  FAILED = 'failed',
}

export enum RefundReason {
  USER_CANCELLATION = 'user_cancellation',
  PROVIDER_CANCELLATION = 'provider_cancellation',
}

export type RefundDocument = HydratedDocument<Refund>;

@Schema({ timestamps: true })
export class Refund {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Payment', required: true })
  paymentId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(BookingType), required: true })
  bookingType: BookingType;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  bookingId: Types.ObjectId;

  @Prop({ type: String, default: null })
  stripeRefundId: string | null;

  // Refunded amount in major units
  @Prop({ required: true, min: 0 })
  amount: number;

  @Prop({ required: true, uppercase: true, trim: true })
  currency: string;

  // Refund percentage applied from the provider's cancellation tier (0-100)
  @Prop({ required: true, min: 0, max: 100 })
  percentage: number;

  @Prop({
    type: String,
    enum: Object.values(RefundReason),
    required: true,
  })
  reason: RefundReason;

  @Prop({
    type: String,
    enum: Object.values(RefundStatus),
    default: RefundStatus.PENDING,
  })
  status: RefundStatus;

  createdAt?: Date;
  updatedAt?: Date;
}

export const RefundSchema = SchemaFactory.createForClass(Refund);