
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import {
  Itinerary,
  ItineraryDocument,
} from './schemas/itinerary.schema';
import { CreateItineraryDto } from './dto/create-itinerary.dto';

@Injectable()
export class ItinerariesService {
  constructor(
    @InjectModel(Itinerary.name)
    private readonly itineraryModel: Model<ItineraryDocument>,
  ) {}

  // ITN-01: Create a new itinerary
  async create(
    createItineraryDto: CreateItineraryDto,
    ownerId: string,
  ) {
    const itinerary = new this.itineraryModel({
      title: createItineraryDto.title,
      country: createItineraryDto.country,
      startDate: new Date(createItineraryDto.startDate),
      isPublic: false,
      ownerId: new Types.ObjectId(ownerId),
    });

    return itinerary.save();
  }
}
