
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  HydratedDocument,
  Schema as MongooseSchema,
  Types,
} from 'mongoose';

// ==========================================
// 1. ACTIVITY SCHEMA
// ==========================================

@Schema({ _id: true })
export class ItineraryActivity {
  _id?: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ trim: true })
  description?: string;

  @Prop({ trim: true })
  startTime?: string;
}

export const ItineraryActivitySchema =
  SchemaFactory.createForClass(ItineraryActivity);

// ==========================================
// 2. ITINERARY DAY SCHEMA
// ==========================================

@Schema({ _id: true })
export class ItineraryDay {
  _id?: Types.ObjectId;

  @Prop({ required: true, min: 1 })
  dayNumber: number;

  @Prop({ required: true, trim: true })
  city: string;

  @Prop({ type: Date, required: true })
  date: Date;

  @Prop({
    type: [ItineraryActivitySchema],
    default: [],
  })
  activities: ItineraryActivity[];
}

export const ItineraryDaySchema =
  SchemaFactory.createForClass(ItineraryDay);

// ==========================================
// 3. MAIN ITINERARY SCHEMA
// ==========================================

export type ItineraryDocument = HydratedDocument<Itinerary>;

@Schema({ timestamps: true })
export class Itinerary {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  ownerId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ required: true, trim: true })
  country: string;

  @Prop({ type: Date, required: true })
  startDate: Date;

  @Prop({ type: Boolean, default: false })
  isPublic: boolean;

  @Prop({
    type: [ItineraryDaySchema],
    default: [],
  })
  days: ItineraryDay[];
}

export const ItinerarySchema =
  SchemaFactory.createForClass(Itinerary);
