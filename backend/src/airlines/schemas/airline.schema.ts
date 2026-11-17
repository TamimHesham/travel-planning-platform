import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type AirlineDocument = HydratedDocument<Airline>;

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
}

export const AirlineSchema = SchemaFactory.createForClass(Airline);