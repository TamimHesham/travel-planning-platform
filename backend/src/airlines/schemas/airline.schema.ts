import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type AirlineDocument = HydratedDocument<Airline>;

@Schema({ _id: false })
export class AirlineBaggagePolicy {
  @Prop({ required: true, min: 0.01 })
  extraBaggagePrice: number;

  @Prop({ required: true, min: 0 })
  maxExtraBagsPerPassenger: number;
}

@Schema({ timestamps: true })
export class Airline {
  @Prop({ type: Number, default: 0, select: false })
  bookingFence: number;
  @Prop({ type: Boolean, default: true, index: true })
  isActive: boolean;
  @Prop({
    required: true,
    trim: true,
  })
  name: string;

  @Prop({
    required: true,
    unique: true,
    uppercase: true,
    trim: true,
  })
  code: string;

  @Prop({
    default: null,
  })
  logo: string;

  @Prop({ type: AirlineBaggagePolicy, default: null })
  baggagePolicy: AirlineBaggagePolicy | null;
}

export const AirlineSchema = SchemaFactory.createForClass(Airline);
