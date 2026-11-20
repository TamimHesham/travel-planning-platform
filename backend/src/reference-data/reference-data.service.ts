import { Airport } from './schemas/airport.schema';
import {
  Injectable,
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Country } from './schemas/country.schema';
import { City } from './schemas/city.schema';
import { Attraction } from './schemas/attraction.schema';
import { validateReferenceData } from './validate-reference-data';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  AttractionsQueryDto,
  CitiesQueryDto,
  ReferencePageQueryDto,
} from './reference-data.dto';

@Injectable()
export class ReferenceDataService {
  constructor(
    @InjectModel(Country.name) private readonly countryModel: Model<Country>,
    @InjectModel(City.name) private readonly cityModel: Model<City>,
    @InjectModel(Attraction.name)
    private readonly attractionModel: Model<Attraction>,
    @InjectModel(Airport.name) private readonly airportModel: Model<Airport>,
  ) {}

  // Explicit insert-missing-only setup operation. Validation and all conflict
  // checks precede writes; existing values/timestamps are never reconciled.
  async seed(data: unknown) {
    try {
      validateReferenceData(data);
    } catch (error: unknown) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Invalid reference data',
      );
    }
    const snapshot = structuredClone(data); // Copy the approved values before asynchronous reads.
    const collections = [
      {
        name: 'countries',
        key: 'code',
        records: snapshot.countries,
        model: this.countryModel as unknown as Model<Record<string, unknown>>,
      },
      {
        name: 'cities',
        key: 'city_id',
        records: snapshot.cities,
        model: this.cityModel as unknown as Model<Record<string, unknown>>,
      },
      {
        name: 'attractions',
        key: 'attraction_id',
        records: snapshot.attractions,
        model: this.attractionModel as unknown as Model<
          Record<string, unknown>
        >,
      },
    ];
    const pending: {
      model: Model<Record<string, unknown>>;
      name: string;
      record: Record<string, string>;
    }[] = [];
    let alreadyPresent = 0;
    for (const collection of collections) {
      const records: Record<string, string>[] = collection.records.map(
        (record) => ({ ...record }),
      );
      const fields = Object.fromEntries(
        Object.keys(records[0] ?? {}).map((key) => [key, 1]),
      );
      const stored = await collection.model
        .find({
          [collection.key]: { $in: records.map((row) => row[collection.key]) },
        })
        .select({ ...fields, _id: 0 })
        .lean()
        .exec();
      const existing = new Map<string, Record<string, unknown>>();
      for (const row of stored) {
        const id = String(row[collection.key]);
        if (existing.has(id))
          throw new ConflictException(
            `Duplicate stored reference identifier in ${collection.name}`,
          );
        existing.set(id, row);
      }
      for (const record of records) {
        const row = existing.get(record[collection.key]);
        if (
          row &&
          !Object.entries(record).every(([key, value]) => row[key] === value)
        )
          throw new ConflictException(
            `Stored ${collection.name} record differs from the approved dataset; no reconciliation performed`,
          );
        if (row) alreadyPresent++;
        else
          pending.push({
            model: collection.model,
            name: collection.name,
            record,
          });
      }
    }
    let inserted = 0;
    for (const { model, name, record } of pending) {
      const now = new Date();
      try {
        // Full equality predicate + unique identifier index makes a concurrent
        // conflicting insert fail instead of changing its values. No $set.
        const result = await model.updateOne(
          record,
          { $setOnInsert: { ...record, createdAt: now, updatedAt: now } },
          {
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
            timestamps: false,
          },
        );
        if (result.upsertedCount === 1) inserted++;
        else alreadyPresent++;
      } catch (error: unknown) {
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 11000
        )
          throw new ConflictException(
            `Concurrent ${name} identifier collision; inspect and retry without overwriting`,
          );
        throw error;
      }
    }
    return {
      message: 'Reference data seeded successfully',
      mode: 'insert-missing-only',
      countries: snapshot.countries.length,
      cities: snapshot.cities.length,
      attractions: snapshot.attractions.length,
      inserted,
      alreadyPresent,
    };
  }

  private query<T extends object>(type: new () => T, input: unknown): T {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.values(input).some((value) => value === null)
    )
      throw new BadRequestException(
        'Reference filters must be a non-null object',
      );
    const dto = plainToInstance(type, input);
    const errors = validateSync(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });
    if (errors.length)
      throw new BadRequestException({
        message: 'Invalid reference filters',
        fields: errors.map((error) => error.property),
      });
    return dto;
  }

  private page<T>(items: T[], total: number, page: number) {
    return {
      items,
      total,
      page,
      pageSize: 10,
      totalPages: Math.ceil(total / 10),
    };
  }

  async listCountries(input: unknown = {}) {
    const dto = this.query(ReferencePageQueryDto, input),
      page = dto.page ?? 1;
    const [rows, total] = await Promise.all([
      this.countryModel
        .find({})
        .select({ _id: 0, code: 1, name: 1, currency: 1 })
        .sort({ code: 1, _id: 1 })
        .skip((page - 1) * 10)
        .limit(10)
        .lean()
        .exec(),
      this.countryModel.countDocuments({}).exec(),
    ]);
    return this.page(
      rows.map(({ code, name, currency }) => ({ code, name, currency })),
      total,
      page,
    );
  }

  async listCities(input: unknown = {}) {
    const dto = this.query(CitiesQueryDto, input),
      page = dto.page ?? 1;
    const filter = dto.countryCode ? { country_code: dto.countryCode } : {};
    const [rows, total] = await Promise.all([
      this.cityModel
        .find(filter)
        .select({ _id: 0, city_id: 1, name: 1, country_code: 1 })
        .sort({ city_id: 1, _id: 1 })
        .skip((page - 1) * 10)
        .limit(10)
        .lean()
        .exec(),
      this.cityModel.countDocuments(filter).exec(),
    ]);
    return this.page(
      rows.map(({ city_id, name, country_code }) => ({
        city_id,
        name,
        country_code,
      })),
      total,
      page,
    );
  }

  async listAttractions(input: unknown = {}) {
    const dto = this.query(AttractionsQueryDto, input),
      page = dto.page ?? 1;
    const filter = dto.cityId ? { city_id: dto.cityId } : {};
    const [rows, total] = await Promise.all([
      this.attractionModel
        .find(filter)
        .select({ _id: 0, attraction_id: 1, name: 1, city_id: 1 })
        .sort({ attraction_id: 1, _id: 1 })
        .skip((page - 1) * 10)
        .limit(10)
        .lean()
        .exec(),
      this.attractionModel.countDocuments(filter).exec(),
    ]);
    return this.page(
      rows.map(({ attraction_id, name, city_id }) => ({
        attraction_id,
        name,
        city_id,
      })),
      total,
      page,
    );
  }

  async listSupportedCurrencies(input: unknown = {}) {
    const dto = this.query(ReferencePageQueryDto, input),
      page = dto.page ?? 1;
    const codes: unknown[] = await this.countryModel
      .distinct('currency')
      .exec();
    if (
      codes.some((code) => typeof code !== 'string' || !/^[A-Z]{3}$/.test(code))
    )
      throw new ServiceUnavailableException(
        'Stored country currency data requires review',
      );
    const supported = [...new Set(codes as string[])].sort();
    return this.page(
      supported.slice((page - 1) * 10, page * 10),
      supported.length,
      page,
    );
  }

  async resolveCountry(value: string) {
    const country = await this.countryModel.findOne({
      $or: [{ code: value.trim().toUpperCase() }, { name: value.trim() }],
    }).collation({ locale: 'en', strength: 2 }).lean().exec();
    if (!country) throw new BadRequestException('Select a supported country');
    return country;
  }

  async resolveCity(value: string, countryCodes: string[]) {
    const cities = await this.cityModel.find({
      country_code: { $in: countryCodes },
      $or: [{ city_id: value.trim() }, { name: value.trim() }],
    }).collation({ locale: 'en', strength: 2 }).limit(2).lean().exec();
    if (cities.length !== 1) throw new BadRequestException('Select an unambiguous city in the itinerary countries');
    return cities[0];
  }

  async requireSupportedCurrency(value: string) {
    const currency = value.trim().toUpperCase();
    if (!await this.countryModel.exists({ currency })) {
      throw new BadRequestException('Select a supported currency');
    }
    return currency;
  }

  searchCountryCodes(pattern: RegExp) {
    return this.countryModel.distinct('code', { $or: [{ name: pattern }, { code: pattern }] }).exec();
  }

  findAirportsForCity(city: string, country: string) {
    return this.airportModel.find({ city, country })
      .collation({ locale: 'en', strength: 2 }).sort({ iataCode: 1 }).lean().exec();
  }

  async listAirports(input: unknown = {}) {
    const dto = this.query(ReferencePageQueryDto, input);
    const page = dto.page ?? 1;
    const [items, total] = await Promise.all([
      this.airportModel.find().sort({ iataCode: 1, _id: 1 })
        .skip((page - 1) * 10).limit(10).lean().exec(),
      this.airportModel.countDocuments().exec(),
    ]);
    return this.page(items, total, page);
  }

  async findAllAirports() {
    return this.airportModel.find().sort({ iataCode: 1 }).exec();
  }

  async findAirportByIataCode(iataCode: string) {
    const normalizedCode = iataCode.trim().toUpperCase();

    if (!/^[A-Z]{3}$/.test(normalizedCode)) {
      throw new BadRequestException(
        'IATA code must contain exactly three letters',
      );
    }

    return this.airportModel.findOne({ iataCode: normalizedCode }).exec();
  }
}
