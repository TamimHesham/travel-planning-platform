import { join, resolve } from 'node:path';
import { stat, unlink } from 'node:fs/promises';
import { storeImage } from '../common/image-upload';

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { Airline, AirlineDocument } from './schemas/airline.schema';
import { CreateAirlineDto } from './dto/create-airline.dto';
import { UpdateAirlineDto } from './dto/update-airline.dto';
import { UpsertCancellationPolicyDto } from './dto/cancellation-policy.dto';
import {
  AirlineCancellationPolicy,
  AirlineCancellationPolicyDocument,
} from './schemas/airline-cancellation-policy.schema';

const AIRLINE_LOGOS = resolve('uploads/airlines');
const LOGO_URL = '/api/airlines/media/';

@Injectable()
export class AirlinesService {
  constructor(
    @InjectModel(Airline.name)
    private readonly airlineModel: Model<AirlineDocument>,
    @InjectModel(AirlineCancellationPolicy.name)
    private readonly cancellationPolicyModel: Model<AirlineCancellationPolicyDocument>,
  ) {}

  async create(createAirlineDto: CreateAirlineDto) {
    try {
      return await this.airlineModel.create(createAirlineDto);
    } catch (error) {
      if (
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === 11000
) {
        throw new ConflictException('Airline code already exists');
      }
      throw error;
    }
  }

  async findAll(page = 1) {
    if (!Number.isSafeInteger(page) || page < 1) throw new BadRequestException('Invalid page');
    const [items, total] = await Promise.all([
      this.airlineModel.find().sort({ code: 1, _id: 1 }).skip((page - 1) * 10).limit(10).exec(),
      this.airlineModel.countDocuments().exec(),
    ]);
    return { items, total, page, pageSize: 10, totalPages: Math.ceil(total / 10) };
  }

  async findOne(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid airline ID');
    }

    const airline = await this.airlineModel.findById(id).exec();

    if (!airline) {
      throw new NotFoundException('Airline not found');
    }

    return airline;
  }

  async update(id: string, updateAirlineDto: UpdateAirlineDto) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid airline ID');
    }

    try {
      const airline = await this.airlineModel
        .findByIdAndUpdate(id, updateAirlineDto, {
          new: true,
          runValidators: true,
        })
        .exec();

      if (!airline) {
        throw new NotFoundException('Airline not found');
      }

      return airline;
    } catch (error) {
if (
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === 11000
) {        throw new ConflictException('Airline code already exists');
      }
      throw error;
    }
  }

  async uploadLogo(id: string, file: Express.Multer.File) {
    const filename = await storeImage(AIRLINE_LOGOS, file);
    try {
      return await this.updateLogo(id, LOGO_URL + filename);
    } catch (error) {
      await unlink(join(AIRLINE_LOGOS, filename)).catch(() => undefined);
      throw error;
    }
  }

  async getLogoPath(filename: string) {
    if (!/^[a-f0-9-]{36}\.(jpg|png)$/.test(filename)) throw new NotFoundException('Logo not found');
    const path = join(AIRLINE_LOGOS, filename);
    if (!await this.airlineModel.exists({ logo: LOGO_URL + filename }) ||
        !await stat(path).then((file) => file.isFile()).catch(() => false)) {
      throw new NotFoundException('Logo not found');
    }
    return path;
  }

  async updateLogo(id: string, logoUrl: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid airline ID');
    }

    const airline = await this.airlineModel
      .findByIdAndUpdate(
        id,
        { logo: logoUrl },
        { new: true, runValidators: true },
      )
      .exec();

    if (!airline) {
      throw new NotFoundException('Airline not found');
    }

    return airline;
  }

  async findCancellationPolicy(airlineId: string) {
    const airline = await this.findOne(airlineId);
    return this.cancellationPolicyModel
      .findOne({ airlineId: airline._id })
      .exec();
  }

  async upsertCancellationPolicy(
    airlineId: string,
    policyDto: UpsertCancellationPolicyDto,
  ) {
    const airline = await this.findOne(airlineId);
    const thresholds = new Set<number>();

    for (const tier of policyDto.tiers) {
      if (thresholds.has(tier.daysBeforeDeparture)) {
        throw new BadRequestException(
          'Cancellation policy thresholds must be unique',
        );
      }

      thresholds.add(tier.daysBeforeDeparture);
    }

    const tiers = [...policyDto.tiers].sort(
      (first, second) =>
        second.daysBeforeDeparture - first.daysBeforeDeparture,
    );

    return this.cancellationPolicyModel
      .findOneAndUpdate(
        { airlineId: airline._id },
        { airlineId: airline._id, tiers },
        {
          new: true,
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true,
        },
      )
      .exec();
  }
}
