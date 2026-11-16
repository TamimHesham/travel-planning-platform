
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type AttractionDocument = HydratedDocument<Attraction>;

@Schema({ collection: 'attractions', timestamps: true })
export class Attraction {
  @Prop({ required: true, unique: true, trim: true })
  attraction_id: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, trim: true })
  city_id: string;
}

export const AttractionSchema = SchemaFactory.createForClass(Attraction);
