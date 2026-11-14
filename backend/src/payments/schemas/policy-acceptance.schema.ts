import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BookingType } from './payment.schema';

export type PolicyAcceptanceDocument = HydratedDocument<PolicyAcceptance>;

@Schema({ timestamps: true })
export class PolicyAcceptance {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(BookingType), required: true })
  bookingType: BookingType;

  @Prop({ type: Types.ObjectId, required: true })
  bookingId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  acceptedAt: Date;

  // Copy of the policies shown to the user at acceptance time
  @Prop({ type: Object, default: {} })
  policySnapshot: Record<string, unknown>;
}

export const PolicyAcceptanceSchema =
  SchemaFactory.createForClass(PolicyAcceptance);

PolicyAcceptanceSchema.index(
  { bookingType: 1, bookingId: 1, userId: 1 },
  { unique: true },
);