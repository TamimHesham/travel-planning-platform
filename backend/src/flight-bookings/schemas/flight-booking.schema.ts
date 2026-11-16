import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FlightBookingDocument = HydratedDocument<FlightBooking>;

export enum FlightBookingStatus {
  PENDING_PAYMENT = 'pending_payment',
  CONFIRMED = 'confirmed',
  COMPLETED = 'completed',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
}

export enum FlightRefundStatus {
  PENDING = 'pending',
  REFUNDED = 'refunded',
  FAILED = 'failed',
}

export enum FlightPassengerType {
  ADULT = 'adult',
  CHILD = 'child',
  INFANT = 'infant',
}

@Schema({ _id: false })
export class Passenger {
  @Prop({ required: true, trim: true, maxlength: 100 }) firstName: string;
  @Prop({ required: true, trim: true, maxlength: 100 }) lastName: string;
  @Prop({ required: true, trim: true, uppercase: true, minlength: 2, maxlength: 3 }) nationality: string;
  @Prop({ required: true, trim: true, uppercase: true, maxlength: 30 }) passportNumber: string;
  @Prop({ required: true, type: Date }) dateOfBirth: Date;
  @Prop({ required: true, type: String, enum: FlightPassengerType }) passengerType: FlightPassengerType;
  @Prop({ default: 0, min: 0 }) extraBags: number;
  @Prop({ type: [Number], default: [] }) extraBaggageWeightsKg: number[];
}

export const PassengerSchema = SchemaFactory.createForClass(Passenger);

@Schema({ _id: false })
export class FlightBookingSegment {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Flight' }) flightId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, ref: 'Airline' }) airlineId: Types.ObjectId;
  @Prop({ required: true, trim: true }) flightNumber: string;
  @Prop({ required: true, trim: true }) cabinCategory: string;
  @Prop({ required: true, type: Date }) departureAtUtc: Date;
  @Prop({ required: true, type: Date }) arrivalAtUtc: Date;
  @Prop({ required: true, min: 0 }) pricePerSeat: number;
  @Prop({ required: true, uppercase: true }) currency: string;
  @Prop({ type: Object, required: true }) baggageSnapshot: Record<string, unknown>;
  @Prop({ type: Object, default: null }) cancellationPolicySnapshot: Record<string, unknown> | null;
}

export const FlightBookingSegmentSchema = SchemaFactory.createForClass(FlightBookingSegment);

@Schema({ timestamps: true })
export class FlightBooking {
  @Prop({ type: Types.ObjectId, required: true, index: true, ref: 'User' }) userId: Types.ObjectId;
  /** Outbound/one-way flight ID retained for direct lookup and Task 2 integration. */
  @Prop({ type: Types.ObjectId, required: true, index: true, ref: 'Flight' }) flightId: Types.ObjectId;
  @Prop({ required: true, trim: true }) cabinClass: string;
  @Prop({ type: [FlightBookingSegmentSchema], required: true, validate: (segments: unknown[]) => segments.length >= 1 && segments.length <= 2 }) segments: FlightBookingSegment[];
  @Prop({ type: [PassengerSchema], required: true }) passengers: Passenger[];
  @Prop({ required: true, min: 0 }) totalPrice: number;
  @Prop({ required: true, uppercase: true, minlength: 3, maxlength: 3 }) currency: string;
  @Prop({ required: true, unique: true, index: true }) bookingReference: string;
  @Prop({ required: true, type: String, enum: FlightBookingStatus, default: FlightBookingStatus.PENDING_PAYMENT, index: true }) status: FlightBookingStatus;
  @Prop({ type: String, default: null, index: true }) paymentId: string | null;
  @Prop({ type: Date, default: null, index: true }) holdExpiresAt: Date | null;
  @Prop({ type: Date, default: null }) policiesAcceptedAt: Date | null;
  @Prop({ type: Date, default: null }) cancelledAt: Date | null;
  @Prop({ type: String, default: null }) cancellationReason: string | null;
  @Prop({ type: Number, default: 0, min: 0 }) refundAmount: number;
  @Prop({ type: String, enum: FlightRefundStatus, default: null }) refundStatus: FlightRefundStatus | null;
  @Prop({ type: Date, default: null }) completedAt: Date | null;
  @Prop({ type: Date, required: true, index: true }) finalArrivalAtUtc: Date;
}

export const FlightBookingSchema = SchemaFactory.createForClass(FlightBooking);
FlightBookingSchema.index({ userId: 1, createdAt: -1 });
FlightBookingSchema.index({ 'segments.flightId': 1, status: 1 });

@Schema({ timestamps: true })
export class FlightSeatClaim {
  @Prop({ type: Types.ObjectId, required: true, index: true, ref: 'Flight' }) flightId: Types.ObjectId;
  @Prop({ required: true, trim: true }) cabinClass: string;
  @Prop({ required: true, min: 0 }) slot: number;
  @Prop({ type: Types.ObjectId, required: true, index: true, ref: FlightBooking.name }) bookingId: Types.ObjectId;
  @Prop({ type: Date, default: null, index: true }) holdExpiresAt: Date | null;
  @Prop({ required: true, enum: ['held', 'booked'], default: 'held' }) state: 'held' | 'booked';
}

export const FlightSeatClaimSchema = SchemaFactory.createForClass(FlightSeatClaim);
FlightSeatClaimSchema.index({ flightId: 1, cabinClass: 1, slot: 1 }, { unique: true });
FlightSeatClaimSchema.index({ holdExpiresAt: 1 }, { expireAfterSeconds: 0 });
