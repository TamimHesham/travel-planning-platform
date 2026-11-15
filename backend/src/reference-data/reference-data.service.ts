import { Injectable } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import {
  Airport,
  AirportDocument,
} from './schemas/airport.schema';

@Injectable()
export class ReferenceDataService {
  constructor(
    @InjectModel(Airport.name)
    private readonly airportModel: Model<AirportDocument>,
  ) {}

  async findAllAirports() {
    return this.airportModel
      .find()
      .sort({ iataCode: 1 })
      .exec();
  }

  async findAirportByIataCode(iataCode: string) {
    const normalizedCode = iataCode.trim().toUpperCase();

    if (!/^[A-Z]{3}$/.test(normalizedCode)) {
      throw new BadRequestException(
        'IATA code must contain exactly three letters',
      );
    }

    return this.airportModel
      .findOne({ iataCode: normalizedCode })
      .exec();
  }
}
