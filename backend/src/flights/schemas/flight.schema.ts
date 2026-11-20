import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FlightDocument = HydratedDocument<Flight>;

export enum FlightStatus {
  SCHEDULED = 'scheduled',
  CANCELLED = 'cancelled',
  DEPARTED = 'departed',
}

export enum CabinCategory {
  ECONOMY = 'economy',
  PREMIUM_ECONOMY = 'premium_economy',
  BUSINESS = 'business',
  FIRST = 'first',
}

@Schema({ _id: false })
export class CabinInventory {
  @Prop({
    required: true,
    type: String,
    enum: CabinCategory,
  })
  category: CabinCategory;

  @Prop({ required: true, min: 1 })
  totalSeats: number;

  @Prop({ required: true, min: 0.01 })
  price: number;

  @Prop({
    required: true,
    trim: true,
    uppercase: true,
    match: /^[A-Z]{3}$/,
  })
  currency: string;

  @Prop({ required: true, min: 0 })
  freeBaggageAllowanceKg: number;

  @Prop({ type: Number, min: 0, default: 0 })
  freeBaggageAllowanceBags?: number;

  @Prop({ required: true, min: 0, default: 0 })
  extraBaggagePrice: number;

  @Prop({ required: true, min: 0, default: 0 })
  maxExtraBagsPerPassenger: number;

  @Prop({ required: true, min: 0, default: 0 })
  maxExtraBaggageWeightKg: number;
}

@Schema({ timestamps: true })
export class Flight {
  @Prop({
    type: Types.ObjectId,
    ref: 'Airline',
    required: true,
  })
  airlineId: Types.ObjectId;

  @Prop({ required: true, trim: true, uppercase: true })
  flightNumber: string;

  @Prop({
    type: Types.ObjectId,
    ref: 'Airport',
    required: true,
  })
  departureAirportId: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'Airport',
    required: true,
  })
  arrivalAirportId: Types.ObjectId;

  @Prop({ required: true })
  departureAtUtc: Date;

  @Prop({ required: true })
  arrivalAtUtc: Date;

  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  departureLocalDate: string;

  @Prop({
    type: String,
    enum: FlightStatus,
    default: FlightStatus.SCHEDULED,
  })
  status: FlightStatus;

  @Prop({ default: false })
  hasBooking?: boolean;

  @Prop({ type: Number })
  bookingFence?: number;

  @Prop({
    type: [CabinInventory],
    default: [],
  })
  cabins: CabinInventory[];
}

export const FlightSchema = SchemaFactory.createForClass(Flight);

FlightSchema.index(
  {
    airlineId: 1,
    flightNumber: 1,
    departureLocalDate: 1,
  },
  { unique: true },
);
