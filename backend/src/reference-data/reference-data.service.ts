import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Country } from './schemas/country.schema';
import { City } from './schemas/city.schema';
import { Attraction } from './schemas/attraction.schema';
import { validateReferenceData } from './validate-reference-data';

@Injectable()
export class ReferenceDataService {
  constructor(
    @InjectModel(Country.name) private readonly countryModel: Model<Country>,
    @InjectModel(City.name) private readonly cityModel: Model<City>,
    @InjectModel(Attraction.name)
    private readonly attractionModel: Model<Attraction>,
  ) {}

  // GEN-12: Airports belong to Member 2. No airport model is registered here.
  async seed(data: unknown) {
    try {
      validateReferenceData(data);
    } catch (error: unknown) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Invalid reference data',
      );
    }
    // Existing upsert semantics retained; execution needs separate approval.
    for (const country of data.countries) {
      await this.countryModel.updateOne(
        { code: country.code },
        { $set: country },
        { upsert: true, runValidators: true },
      );
    }
    for (const city of data.cities) {
      await this.cityModel.updateOne(
        { city_id: city.city_id },
        { $set: city },
        { upsert: true, runValidators: true },
      );
    }
    for (const attraction of data.attractions) {
      await this.attractionModel.updateOne(
        { attraction_id: attraction.attraction_id },
        { $set: attraction },
        { upsert: true, runValidators: true },
      );
    }
    return {
      message: 'Reference data seeded successfully',
      countries: data.countries.length,
      cities: data.cities.length,
      attractions: data.attractions.length,
    };
  }
}
