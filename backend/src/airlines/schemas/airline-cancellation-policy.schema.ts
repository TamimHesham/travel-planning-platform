import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AirlineCancellationPolicyDocument =
  HydratedDocument<AirlineCancellationPolicy>;

@Schema({ _id: false })
export class CancellationPolicyTier {
  @Prop({ required: true, min: 0 })
  daysBeforeDeparture: number;

  @Prop({ required: true, min: 0, max: 100 })
  refundPercentage: number;
}

@Schema({ timestamps: true })
export class AirlineCancellationPolicy {
  @Prop({
    type: Types.ObjectId,
    ref: 'Airline',
    required: true,
    unique: true,
  })
  airlineId: Types.ObjectId;

  @Prop({
    type: [CancellationPolicyTier],
    required: true,
    minlength: 1,
  })
  tiers: CancellationPolicyTier[];
}

export const AirlineCancellationPolicySchema =
  SchemaFactory.createForClass(AirlineCancellationPolicy);
