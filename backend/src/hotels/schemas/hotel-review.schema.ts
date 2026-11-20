import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type HotelReviewDocument = HydratedDocument<HotelReview>;

@Schema({ timestamps: true })
export class HotelReview {
  @Prop({ default: false })
  isHidden: boolean;

  @Prop({
    type: Types.ObjectId,
    ref: 'Hotel',
    required: true,
    index: true,
  })
  hotelId: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, unique: true })
  reservationId: Types.ObjectId;

  @Prop({ required: true, min: 1, max: 5, type: Number })
  rating: number;

  @Prop({ trim: true, maxlength: 1000 })
  review?: string;
}

export const HotelReviewSchema = SchemaFactory.createForClass(HotelReview);
HotelReviewSchema.index({ hotelId: 1, createdAt: -1 });
