import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type HotelDocument = HydratedDocument<Hotel>;

@Schema({ _id: false })
export class CancellationTier {
  @Prop({ required: true, min: 0, type: Number })
  daysBeforeCheckIn: number;

  @Prop({ required: true, min: 0, max: 100, type: Number })
  refundPercentage: number;
}

export const CancellationTierSchema =
  SchemaFactory.createForClass(CancellationTier);

@Schema({ _id: false })
export class HotelPolicy {
  @Prop({ required: true, trim: true })
  checkInTime: string;

  @Prop({ required: true, trim: true })
  checkOutTime: string;

  @Prop({ type: [CancellationTierSchema], default: [] })
  cancellationTiers: CancellationTier[];

  @Prop({ type: [String], default: [] })
  houseRules: string[];
}

export const HotelPolicySchema = SchemaFactory.createForClass(HotelPolicy);

@Schema({ timestamps: true })
export class Hotel {
  @Prop({ type: Number, default: 0, select: false })
  bookingFence: number;
  @Prop({ required: true, trim: true, maxlength: 120 })
  name: string;

  @Prop({ required: true, trim: true, maxlength: 2000 })
  description: string;

  @Prop({ required: true, trim: true })
  address: string;

  @Prop({ required: true, trim: true, index: true })
  city: string;

  @Prop({ required: true, trim: true, index: true })
  country: string;

  @Prop({ required: true, min: 1, max: 5 })
  starRating: number;

  @Prop({
    type: [String],
    default: [],
    validate: {
      validator: (photos: string[]) => photos.length <= 5,
      message: 'A hotel may have no more than five photos',
    },
  })
  photos: string[];

  @Prop({ type: Number, default: null, min: 1, max: 5 })
  averageRating: number | null;

  @Prop({ type: Number, default: 0, min: 0 })
  ratingCount: number;

  @Prop({ type: [String], default: [] })
  amenities: string[];

  @Prop({ type: HotelPolicySchema, required: true })
  policy: HotelPolicy;

  @Prop({
    type: Types.ObjectId,
    ref: 'User',
    default: null,
    index: true,
  })
  moderatorId: Types.ObjectId | null;

  @Prop({ type: Boolean, default: true, index: true })
  isActive: boolean;
}

export const HotelSchema = SchemaFactory.createForClass(Hotel);
HotelSchema.index({ city: 1, country: 1, isActive: 1 });
