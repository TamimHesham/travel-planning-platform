import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type HotelBookingDocument = HydratedDocument<HotelBooking>;

export enum HotelBookingStatus {
  PENDING_PAYMENT = 'pending_payment',
  CONFIRMED = 'confirmed',
  COMPLETED = 'completed',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
}

export enum HotelRefundStatus {
  PENDING = 'pending',
  REFUNDED = 'refunded',
  FAILED = 'failed',
}

@Schema({ _id: false })
export class HotelRoomAllocation {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Room' }) roomId: Types.ObjectId;
  @Prop({ required: true, min: 0 }) adults: number;
  @Prop({ type: [Number], default: [] }) childAges: number[];
}
export const HotelRoomAllocationSchema = SchemaFactory.createForClass(HotelRoomAllocation);

@Schema({ _id: false })
export class HotelRoomPriceSnapshot {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Room' }) roomId: Types.ObjectId;
  @Prop({ type: String, default: null }) roomName: string | null;
  @Prop({ required: true, min: 0 }) pricePerNight: number;
  @Prop({ required: true, min: 1 }) nights: number;
  @Prop({ required: true, min: 0 }) subtotal: number;
}
export const HotelRoomPriceSnapshotSchema = SchemaFactory.createForClass(HotelRoomPriceSnapshot);

@Schema({ timestamps: true })
export class HotelBooking {
  @Prop({ type: Types.ObjectId, required: true, index: true, ref: 'User' }) userId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true, ref: 'Hotel' }) hotelId: Types.ObjectId;
  @Prop({ type: String, default: null }) hotelName: string | null;
  @Prop({ type: [Types.ObjectId], required: true, ref: 'Room' }) roomIds: Types.ObjectId[];
  @Prop({ type: [HotelRoomAllocationSchema], required: true }) roomAllocations: HotelRoomAllocation[];
  @Prop({ required: true, type: Date, index: true }) checkIn: Date;
  @Prop({ required: true, type: Date, index: true }) checkOut: Date;
  @Prop({ required: true, min: 1 }) guests: number;
  @Prop({ required: true, min: 1 }) nights: number;
  @Prop({ required: true, min: 0 }) totalPrice: number;
  @Prop({ required: true, uppercase: true, minlength: 3, maxlength: 3 }) currency: string;
  @Prop({ type: [HotelRoomPriceSnapshotSchema], required: true }) priceSnapshots: HotelRoomPriceSnapshot[];
  @Prop({ type: Object, default: null }) cancellationPolicySnapshot: Record<string, unknown> | null;
  @Prop({ type: Object, default: null }) checkInOutSnapshot: Record<string, unknown> | null;
  @Prop({ required: true, unique: true, index: true }) bookingReference: string;
  @Prop({ required: true, type: String, enum: HotelBookingStatus, default: HotelBookingStatus.PENDING_PAYMENT, index: true }) status: HotelBookingStatus;
  @Prop({ type: String, default: null, index: true }) paymentId: string | null;
  @Prop({ type: Date, default: null, index: true }) holdExpiresAt: Date | null;
  @Prop({ type: Date, default: null }) policiesAcceptedAt: Date | null;
  @Prop({ type: Date, default: null }) cancelledAt: Date | null;
  @Prop({ type: String, default: null }) cancellationReason: string | null;
  @Prop({ type: Number, default: 0, min: 0 }) refundAmount: number;
  @Prop({ type: String, enum: HotelRefundStatus, default: null }) refundStatus: HotelRefundStatus | null;
  @Prop({ type: Date, default: null }) completedAt: Date | null;
}

export const HotelBookingSchema = SchemaFactory.createForClass(HotelBooking);
HotelBookingSchema.index({ userId: 1, createdAt: -1 });
HotelBookingSchema.index({ roomIds: 1, checkIn: 1, checkOut: 1 });

@Schema({ timestamps: true })
export class HotelRoomNightClaim {
  @Prop({ type: Types.ObjectId, required: true, index: true, ref: 'Hotel' }) hotelId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true, ref: 'Room' }) roomId: Types.ObjectId;
  @Prop({ required: true, type: Date }) night: Date;
  @Prop({ type: Types.ObjectId, required: true, index: true, ref: HotelBooking.name }) bookingId: Types.ObjectId;
  @Prop({ type: Date, default: null, index: true }) holdExpiresAt: Date | null;
  @Prop({ required: true, enum: ['held', 'booked'], default: 'held' }) state: 'held' | 'booked';
}

export const HotelRoomNightClaimSchema = SchemaFactory.createForClass(HotelRoomNightClaim);
HotelRoomNightClaimSchema.index({ roomId: 1, night: 1 }, { unique: true });
HotelRoomNightClaimSchema.index({ holdExpiresAt: 1 }, { expireAfterSeconds: 0 });
