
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
import { UpsertBaggagePolicyDto } from './dto/baggage-policy.dto';
import {
  AirlineCancellationPolicy,
  AirlineCancellationPolicyDocument,
} from './schemas/airline-cancellation-policy.schema';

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

  async findAll() {
    return this.airlineModel.find().exec();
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

  async findBaggagePolicy(airlineId: string) {
    const airline = await this.findOne(airlineId);
    return airline.baggagePolicy;
  }

  async upsertBaggagePolicy(
    airlineId: string,
    policyDto: UpsertBaggagePolicyDto,
  ) {
    const airline = await this.findOne(airlineId);
    const updated = await this.airlineModel.findByIdAndUpdate(
      airline._id,
      { $set: { baggagePolicy: policyDto } },
      { new: true, runValidators: true },
    ).exec();
    if (!updated) throw new NotFoundException('Airline not found');
    return updated.baggagePolicy;
  }

  async findCancellationPolicy(airlineId: string) {
    await this.findOne(airlineId);
    return this.cancellationPolicyModel
      .findOne({ airlineId })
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
