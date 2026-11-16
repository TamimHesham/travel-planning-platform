import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AvailabilityDocument = HydratedDocument<Availability>;

@Schema({ _id: false })
export class BookablePeriod {
  @Prop({ required: true, type: Date })
  startDate: Date;

  @Prop({ required: true, type: Date })
  endDate: Date;
}

export const BookablePeriodSchema =
  SchemaFactory.createForClass(BookablePeriod);

@Schema({ _id: false })
export class BlockedPeriod {
  @Prop({ required: true, type: Date })
  startDate: Date;

  @Prop({ required: true, type: Date })
  endDate: Date;

  @Prop({ required: true, trim: true, maxlength: 500 })
  reason: string;
}

export const BlockedPeriodSchema =
  SchemaFactory.createForClass(BlockedPeriod);

@Schema({ timestamps: true })
export class Availability {
  @Prop({
    type: Types.ObjectId,
    ref: 'Room',
    required: true,
    unique: true,
  })
  roomId: Types.ObjectId;

  @Prop({ type: [BookablePeriodSchema], default: [] })
  bookablePeriods: BookablePeriod[];

  @Prop({ type: [BlockedPeriodSchema], default: [] })
  blockedPeriods: BlockedPeriod[];
}

export const AvailabilitySchema =
  SchemaFactory.createForClass(Availability);
