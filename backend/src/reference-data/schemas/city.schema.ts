
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CityDocument = HydratedDocument<City>;

@Schema({ collection: 'cities', timestamps: true })
export class City {
  @Prop({ required: true, unique: true, trim: true })
  city_id: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, trim: true })
  country_code: string;
}

export const CitySchema = SchemaFactory.createForClass(City);
