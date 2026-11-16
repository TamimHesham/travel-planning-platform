import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type RoomDocument = HydratedDocument<Room>;

export enum RoomType {
  SINGLE = 'single',
  DOUBLE = 'double',
  TWIN = 'twin',
  SUITE = 'suite',
  FAMILY = 'family',
  OTHER = 'other',
}

@Schema({ timestamps: true })
export class Room {
  @Prop({
    type: Types.ObjectId,
    ref: 'Hotel',
    required: true,
    index: true,
  })
  hotelId: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 100 })
  roomNumber: string;

  @Prop({ type: String, enum: RoomType, required: true })
  roomType: RoomType;

  @Prop({ required: true, trim: true, maxlength: 2000 })
  description: string;

  @Prop({ required: true, min: 1 })
  bedCount: number;

  @Prop({ required: true, min: 1 })
  capacity: number;

  @Prop({ required: true, min: 0.01 })
  pricePerNight: number;

  @Prop({
    required: true,
    trim: true,
    uppercase: true,
    minlength: 3,
    maxlength: 3,
  })
  currency: string;

  @Prop({ type: [String], default: [] })
  amenities: string[];

  @Prop({ type: Boolean, default: true, index: true })
  isActive: boolean;
}

export const RoomSchema = SchemaFactory.createForClass(Room);
RoomSchema.index({ hotelId: 1, isActive: 1, pricePerNight: 1, capacity: 1 });
RoomSchema.index({ hotelId: 1, roomNumber: 1 }, { unique: true });
