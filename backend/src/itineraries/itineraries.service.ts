import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CreateItineraryDayDto } from './dto/create-itinerary-day.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { UpdateItineraryDayDto } from './dto/update-itinerary-day.dto';
import { ReorderItineraryDaysDto } from './dto/reorder-itinerary-days.dto';
import { CreateActivityDto } from './dto/create-activity.dto';
import{
      Injectable,
      NotFoundException,
      BadRequestException,
} from '@nestjs/common'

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

  
  // ITN-03: Retrieve all itineraries belonging to a user
  async findAll(ownerId: string) {
    if (!Types.ObjectId.isValid(ownerId)) {
      throw new BadRequestException('Invalid user ID');
    }

    return this.itineraryModel
      .find({ ownerId: new Types.ObjectId(ownerId) })
      .sort({ createdAt: -1 })
      .exec();
  }

  // ITN-03: Retrieve one itinerary belonging to a user
  async findOne(id: string, ownerId: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid itinerary ID');
    }

    if (!Types.ObjectId.isValid(ownerId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const itinerary = await this.itineraryModel
      .findOne({
        _id: new Types.ObjectId(id),
        ownerId: new Types.ObjectId(ownerId),
      })
      .exec();

    if (!itinerary) {
      throw new NotFoundException('Itinerary not found');
    }

    return itinerary;
  }


  
  // ITN-01: Update an existing itinerary
  async update(
    id: string,
    ownerId: string,
    updateItineraryDto: UpdateItineraryDto,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid itinerary ID');
    }

    if (!Types.ObjectId.isValid(ownerId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const updatedItinerary = await this.itineraryModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          ownerId: new Types.ObjectId(ownerId),
        },
        { $set: updateItineraryDto },
        {
          new: true,
          runValidators: true,
        },
      )
      .exec();

    if (!updatedItinerary) {
      throw new NotFoundException('Itinerary not found');
    }

    return updatedItinerary;
  }

  
  // ITN-01: Delete an itinerary
  async remove(id: string, ownerId: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid itinerary ID');
    }

    if (!Types.ObjectId.isValid(ownerId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const deletedItinerary = await this.itineraryModel
      .findOneAndDelete({
        _id: new Types.ObjectId(id),
        ownerId: new Types.ObjectId(ownerId),
      })
      .exec();

    if (!deletedItinerary) {
      throw new NotFoundException('Itinerary not found');
    }

    return {
      message: 'Itinerary deleted successfully',
    };
  }


  
  // ITN-05: Add a new day to an itinerary
  async addDay(
    itineraryId: string,
    ownerId: string,
    createDayDto: CreateItineraryDayDto,
  ) {
    // Find the itinerary and verify ownership
    const itinerary = await this.findOne(itineraryId, ownerId);

    // Calculate the next day number
    const dayNumber = itinerary.days.length + 1;

    // Calculate the date automatically
    const date = new Date(itinerary.startDate);

    date.setUTCDate(date.getUTCDate() + dayNumber - 1);

    // Add the new day
   itinerary.days.push({
  dayNumber,
  city: createDayDto.city,
  date,
  activities: [],
});

    // Save the updated itinerary
    return itinerary.save();
  }



  
  // ITN-05: Update a day
  async updateDay(
    itineraryId: string,
    dayId: string,
    ownerId: string,
    updateDayDto: UpdateItineraryDayDto,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }

    const day = itinerary.days.find(
      (d) => d._id?.toString() === dayId,
    );

    if (!day) {
      throw new NotFoundException('Day not found');
    }

    if (updateDayDto.city !== undefined) {
      day.city = updateDayDto.city;
    }

    return itinerary.save();
  }

  
  // ITN-07: Delete an itinerary day
  async removeDay(
    itineraryId: string,
    dayId: string,
    ownerId: string,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }

    const dayIndex = itinerary.days.findIndex(
      (day) => day._id?.toString() === dayId,
    );

    if (dayIndex === -1) {
      throw new NotFoundException('Day not found');
    }

    // Remove the selected day
    itinerary.days.splice(dayIndex, 1);

    // Recalculate day numbers and dates
    itinerary.days.forEach((day, index) => {
      day.dayNumber = index + 1;

      const date = new Date(itinerary.startDate);
      date.setUTCDate(date.getUTCDate() + index);

      day.date = date;
    });

    return itinerary.save();
  }


  
  // ITN-08: Reorder itinerary days
  async reorderDays(
    itineraryId: string,
    ownerId: string,
    reorderDto: ReorderItineraryDaysDto,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    const currentDays = itinerary.days;

    // All existing days must be included exactly once
    if (reorderDto.dayIds.length !== currentDays.length) {
      throw new BadRequestException(
        'You must provide every day ID exactly once',
      );
    }

    // Create a lookup table for existing days
    const dayMap = new Map(
      currentDays.map((day) => [day._id?.toString(), day]),
    );

    // Validate and construct the new order
    const reorderedDays = reorderDto.dayIds.map((dayId) => {
      const day = dayMap.get(dayId);

      if (!day) {
        throw new BadRequestException(
          'One or more day IDs do not belong to this itinerary',
        );
      }

      return day;
    });

    // Recalculate day numbers and dates
    reorderedDays.forEach((day, index) => {
      day.dayNumber = index + 1;

      const date = new Date(itinerary.startDate);
      date.setUTCDate(date.getUTCDate() + index);

      day.date = date;
    });

    itinerary.days = reorderedDays;

    // Tell Mongoose the array was modified
    itinerary.markModified('days');

    return itinerary.save();
  }



  // ITN-10: Add an activity to an itinerary day
  async addActivity(
    itineraryId: string,
    dayId: string,
    ownerId: string,
    createActivityDto: CreateActivityDto,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }

    const day = itinerary.days.find(
      (d) => d._id?.toString() === dayId,
    );

    if (!day) {
      throw new NotFoundException('Day not found');
    }

    day.activities.push({
      title: createActivityDto.title,
      description: createActivityDto.description,
      startTime: createActivityDto.startTime,
    });

    return itinerary.save();
  }





}
