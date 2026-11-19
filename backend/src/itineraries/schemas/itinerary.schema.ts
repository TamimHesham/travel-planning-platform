
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  HydratedDocument,
  Schema as MongooseSchema,
  Types,
} from 'mongoose';

// ==========================================
// 1. ACTIVITY SCHEMA
// ==========================================


 // ==========================================
 // 1. ACTIVITY IMAGE SCHEMA
 // ==========================================

@Schema({ _id: true })
export class ActivityImage {
  _id?: Types.ObjectId;

  @Prop({ required: true, trim: true })
  url: string;

  @Prop({ trim: true })
  caption?: string;
}

export const ActivityImageSchema =
  SchemaFactory.createForClass(ActivityImage);

// ==========================================
// 2. ACTIVITY SCHEMA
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

  @Prop({ type: Number, min: 0 })
  cost?: number;

  @Prop({ type: String, uppercase: true })
  currency?: string;

  @Prop({
    type: [ActivityImageSchema],
    default: [],
  })
  images: ActivityImage[];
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

  @Prop({ type: String })
  cityId?: string;

  @Prop({ type: String })
  notes?: string;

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
// 3. BUDGET ENTRY SCHEMA
// ==========================================

export enum BudgetCategory {
  ACCOMMODATION = 'accommodation',
  FOOD = 'food',
  TRANSPORTATION = 'transportation',
  ACTIVITIES = 'activities',
  OTHER = 'other',
}


// ==========================================
// 4. TRANSPORTATION COST SCHEMA
// ==========================================

export enum TransportMode {
  FLIGHT = 'flight',
  TRAIN = 'train',
  BUS = 'bus',
  CAR = 'car',
  OTHER = 'other',
}

@Schema({ _id: true })
export class TransportCost {
  @Prop({ type: Types.ObjectId })
  dayId?: Types.ObjectId;

  _id?: Types.ObjectId;

  @Prop({ required: true, trim: true })
  fromCity: string;

  @Prop({ required: true, trim: true })
  toCity: string;

  @Prop({
    type: String,
    enum: TransportMode,
    required: true,
  })
  transportMode: TransportMode;

  @Prop({ type: Date, required: true })
  date: Date;

  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  @Prop({
    type: String,
    required: true,
    uppercase: true,
    trim: true,
  })
  currency: string;

  @Prop({ trim: true })
  description?: string;
}

export const TransportCostSchema =
  SchemaFactory.createForClass(TransportCost);


@Schema({ _id: true })
export class BudgetEntry {
  @Prop({ type: Types.ObjectId })
  dayId?: Types.ObjectId;

  _id?: Types.ObjectId;

  @Prop({
    type: String,
    enum: BudgetCategory,
    required: true,
  })
  category: BudgetCategory;

  @Prop({ trim: true })
  description?: string;

  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  @Prop({
    type: String,
    required: true,
    uppercase: true,
    trim: true,
  })
  currency: string;
}

export const BudgetEntrySchema =
  SchemaFactory.createForClass(BudgetEntry);



  // ==========================================
// 3. MAIN ITINERARY SCHEMA
// ==========================================

export type ItineraryDocument = HydratedDocument<Itinerary>;

@Schema({ timestamps: true, optimisticConcurrency: true })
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

  @Prop({ type: [String], default: [] })
  countries?: string[];

  @Prop({ type: Types.ObjectId, ref: 'User' })
  originalAuthorId?: Types.ObjectId;

  @Prop({ type: Date, required: true })
  startDate: Date;

  @Prop({ type: Boolean, default: false })
  isPublic: boolean;

  @Prop({ type: Boolean, default: false })
  isHidden: boolean;

  @Prop({
    type: [ItineraryDaySchema],
    default: [],
  })
  days: ItineraryDay[];

  @Prop({
  type: [BudgetEntrySchema],
  default: [],
})
budgetEntries: BudgetEntry[];

@Prop({
  type: [TransportCostSchema],
  default: [],
})
transportCosts: TransportCost[];

  
}

export const ItinerarySchema =
  SchemaFactory.createForClass(Itinerary);