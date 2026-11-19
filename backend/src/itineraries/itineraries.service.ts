import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CreateItineraryDayDto } from './dto/create-itinerary-day.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { UpdateItineraryDayDto } from './dto/update-itinerary-day.dto';
import { ReorderItineraryDaysDto } from './dto/reorder-itinerary-days.dto';
import { CreateActivityDto } from './dto/create-activity.dto';
import { UpdateActivityDto } from './dto/update-activity.dto';
import { CreateBudgetEntryDto } from './dto/create-budget-entry.dto';
import { UpdateBudgetEntryDto } from './dto/update-budget-entry.dto';
import { ExchangeRateService } from './services/exchange-rate.service';
import { CreateTransportCostDto } from './dto/create-transport-cost.dto';
import { UpdateTransportCostDto } from './dto/update-transport-cost.dto';
import { CreateActivityImageDto } from './dto/create-activity-image.dto';
import { FlightsService } from '../flights/flights.service';
import { HotelsService } from '../hotels/hotels.service';
import { SearchHotelsDto } from '../hotels/dto/search-hotels.dto';
import { ItinerarySearchFlightsDto } from './dto/itinerary-search-flights.dto';
import { ItinerarySearchHotelsDto } from './dto/itinerary-search-hotels.dto';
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
import {
  SearchFlightsDto,
  TripType,
  SearchSortBy,
  SortOrder,
} from '../flights/dto/search-flights.dto';

@Injectable()
export class ItinerariesService {
  constructor(
  @InjectModel(Itinerary.name)
  private readonly itineraryModel: Model<ItineraryDocument>,

  private readonly exchangeRateService: ExchangeRateService,

  private readonly flightsService: FlightsService,

  private readonly hotelsService: HotelsService,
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
  // Update itinerary and recalculate day dates when startDate changes
async update(
  id: string,
  ownerId: string,
  updateItineraryDto: UpdateItineraryDto,
) {
  const itinerary = await this.findOne(id, ownerId);

  if (updateItineraryDto.title !== undefined) {
    itinerary.title = updateItineraryDto.title;
  }

  if (updateItineraryDto.country !== undefined) {
    itinerary.country = updateItineraryDto.country;
  }

  if (updateItineraryDto.isPublic !== undefined) {
    itinerary.isPublic = updateItineraryDto.isPublic;
  }

  if (updateItineraryDto.startDate !== undefined) {
    const newStartDate = new Date(updateItineraryDto.startDate);

    if (Number.isNaN(newStartDate.getTime())) {
      throw new BadRequestException('Invalid start date');
    }

    itinerary.startDate = newStartDate;

    itinerary.days.forEach((day, index) => {
      day.dayNumber = index + 1;

      const date = new Date(newStartDate);
      date.setUTCDate(date.getUTCDate() + index);

      day.date = date;
    });

    itinerary.markModified('days');
  }

  return itinerary.save();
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

    if (new Set(reorderDto.dayIds).size !== reorderDto.dayIds.length) {
  throw new BadRequestException(
    'Duplicate day IDs are not allowed',
  );
}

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
  images: [],
});

    return itinerary.save();
  }



  
  // ITN-10: Update an activity
  async updateActivity(
    itineraryId: string,
    dayId: string,
    activityId: string,
    ownerId: string,
    updateActivityDto: UpdateActivityDto,
  ) {
    // Find itinerary and verify ownership
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }

    if (!Types.ObjectId.isValid(activityId)) {
      throw new BadRequestException('Invalid activity ID');
    }

    // Find the correct day
    const day = itinerary.days.find(
      (d) => d._id?.toString() === dayId,
    );

    if (!day) {
      throw new NotFoundException('Day not found');
    }

    // Find the activity
    const activity = day.activities.find(
      (a) => a._id?.toString() === activityId,
    );

    if (!activity) {
      throw new NotFoundException('Activity not found');
    }

    // Update only the provided fields
    if (updateActivityDto.title !== undefined) {
      activity.title = updateActivityDto.title;
    }

    if (updateActivityDto.description !== undefined) {
      activity.description = updateActivityDto.description;
    }

    if (updateActivityDto.startTime !== undefined) {
      activity.startTime = updateActivityDto.startTime;
    }

    return itinerary.save();
  }


  // ITN-10: Delete an activity
  async removeActivity(
    itineraryId: string,
    dayId: string,
    activityId: string,
    ownerId: string,
  ) {
    // Find itinerary and verify ownership
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }

    if (!Types.ObjectId.isValid(activityId)) {
      throw new BadRequestException('Invalid activity ID');
    }

    // Find the correct day
    const day = itinerary.days.find(
      (d) => d._id?.toString() === dayId,
    );

    if (!day) {
      throw new NotFoundException('Day not found');
    }

    // Find the activity
    const activityIndex = day.activities.findIndex(
      (a) => a._id?.toString() === activityId,
    );

    if (activityIndex === -1) {
      throw new NotFoundException('Activity not found');
    }

    // Remove the activity
    day.activities.splice(activityIndex, 1);

    // Save changes
    await itinerary.save();

    return {
      message: 'Activity deleted successfully',
    };
  }



  // ITN-12: Add a budget entry
  async addBudgetEntry(
    itineraryId: string,
    ownerId: string,
    createBudgetEntryDto: CreateBudgetEntryDto,
  ) {
    // Find itinerary and verify ownership
    const itinerary = await this.findOne(itineraryId, ownerId);

    // Add the expense
    itinerary.budgetEntries.push({
      category: createBudgetEntryDto.category,
      description: createBudgetEntryDto.description,
      amount: createBudgetEntryDto.amount,
      currency: createBudgetEntryDto.currency,
    });

    // Save changes
    return itinerary.save();
  }


  
  // ITN-12: Update a budget entry
  async updateBudgetEntry(
    itineraryId: string,
    entryId: string,
    ownerId: string,
    updateBudgetEntryDto: UpdateBudgetEntryDto,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (!Types.ObjectId.isValid(entryId)) {
      throw new BadRequestException('Invalid budget entry ID');
    }

    // Find the budget entry
    const entry = itinerary.budgetEntries.find(
      (e) => e._id?.toString() === entryId,
    );

    if (!entry) {
      throw new NotFoundException('Budget entry not found');
    }

    // Update only the provided fields
    if (updateBudgetEntryDto.category !== undefined) {
      entry.category = updateBudgetEntryDto.category;
    }

    if (updateBudgetEntryDto.description !== undefined) {
      entry.description = updateBudgetEntryDto.description;
    }

    if (updateBudgetEntryDto.amount !== undefined) {
      entry.amount = updateBudgetEntryDto.amount;
    }

    if (updateBudgetEntryDto.currency !== undefined) {
      entry.currency = updateBudgetEntryDto.currency;
    }

    return itinerary.save();
  }



  
  // ITN-12: Delete a budget entry
  async removeBudgetEntry(
    itineraryId: string,
    entryId: string,
    ownerId: string,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (!Types.ObjectId.isValid(entryId)) {
      throw new BadRequestException('Invalid budget entry ID');
    }

    const entryIndex = itinerary.budgetEntries.findIndex(
      (e) => e._id?.toString() === entryId,
    );

    if (entryIndex === -1) {
      throw new NotFoundException('Budget entry not found');
    }

    // Remove the expense
    itinerary.budgetEntries.splice(entryIndex, 1);

    await itinerary.save();

    return {
      message: 'Budget entry deleted successfully',
    };
  }



  
  
  // ITN-12: Calculate itinerary budget summary with currency conversion
  
  // ITN-12: Calculate complete itinerary budget summary
  async getBudgetSummary(
    itineraryId: string,
    ownerId: string,
    targetCurrency: string,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    const target = targetCurrency.trim().toUpperCase();

    if (!/^[A-Z]{3}$/.test(target)) {
      throw new BadRequestException('Invalid target currency');
    }

    // Original totals grouped by currency
    const totalsByCurrency: Record<string, number> = {};

    // Category totals grouped by currency
    const categoryTotalsByCurrency: Record<
      string,
      Record<string, number>
    > = {};

    // Helper to add an expense to the totals
    const addExpense = (
      category: string,
      amount: number,
      currency: string,
    ) => {
      const normalizedCurrency = currency.toUpperCase();

      totalsByCurrency[normalizedCurrency] ??= 0;
      categoryTotalsByCurrency[normalizedCurrency] ??= {};
      categoryTotalsByCurrency[normalizedCurrency][category] ??= 0;

      totalsByCurrency[normalizedCurrency] += amount;

      categoryTotalsByCurrency[normalizedCurrency][category] += amount;
    };

    // 1. Include ordinary budget entries
    for (const entry of itinerary.budgetEntries) {
      addExpense(
        entry.category,
        entry.amount,
        entry.currency,
      );
    }

    // 2. Include intercity transportation costs
    for (const transport of itinerary.transportCosts) {
      addExpense(
        'transportation',
        transport.amount,
        transport.currency,
      );
    }

    // 3. Convert totals into the requested currency
    let convertedTotal = 0;

    const exchangeRates: Record<
      string,
      { rate: number; date?: string }
    > = {};

    const convertedCategoryTotals: Record<string, number> = {};

    for (const [sourceCurrency, total] of Object.entries(
      totalsByCurrency,
    )) {
      let rate = 1;
      let rateDate: string | undefined;

      if (sourceCurrency !== target) {
        const exchangeData =
          await this.exchangeRateService.getLatestRates(
            sourceCurrency,
          );

        rate = exchangeData.rates[target];

        if (
          typeof rate !== 'number' ||
          !Number.isFinite(rate) ||
          rate <= 0
        ) {
          throw new BadRequestException(
            `Exchange rate unavailable for ${sourceCurrency} to ${target}`,
          );
        }

        rateDate = exchangeData.date;
      }

      exchangeRates[sourceCurrency] = {
        rate,
        date: rateDate,
      };

      convertedTotal += total * rate;

      // Convert category totals
      for (const [category, amount] of Object.entries(
        categoryTotalsByCurrency[sourceCurrency],
      )) {
        convertedCategoryTotals[category] ??= 0;

        convertedCategoryTotals[category] += amount * rate;
      }
    }

    return {
      itineraryId: itinerary._id.toString(),

      // Record counts
      budgetEntryCount: itinerary.budgetEntries.length,
      transportCostCount: itinerary.transportCosts.length,
      totalItems:
        itinerary.budgetEntries.length +
        itinerary.transportCosts.length,

      // Original amounts
      totalsByCurrency,
      categoryTotalsByCurrency,

      // Converted amounts
      targetCurrency: target,
      convertedTotal: Number(convertedTotal.toFixed(2)),

      convertedCategoryTotals: Object.fromEntries(
        Object.entries(convertedCategoryTotals).map(
          ([category, amount]) => [
            category,
            Number(amount.toFixed(2)),
          ],
        ),
      ),

      // Exchange rates used
      exchangeRates,
    };
  }



  
  // ITN: Add intercity transportation cost
  async addTransportCost(
    itineraryId: string,
    ownerId: string,
    createTransportCostDto: CreateTransportCostDto,
  ) {
    // Find itinerary and verify ownership
    const itinerary = await this.findOne(itineraryId, ownerId);

    // Prevent transportation within the same city
    if (
      createTransportCostDto.fromCity.trim().toLowerCase() ===
      createTransportCostDto.toCity.trim().toLowerCase()
    ) {
      throw new BadRequestException(
        'Departure and destination cities must be different',
      );
    }

    // Add transportation cost
    itinerary.transportCosts.push({
      fromCity: createTransportCostDto.fromCity,
      toCity: createTransportCostDto.toCity,
      transportMode: createTransportCostDto.transportMode,
      date: new Date(createTransportCostDto.date),
      amount: createTransportCostDto.amount,
      currency: createTransportCostDto.currency.toUpperCase(),
      description: createTransportCostDto.description,
    });

    // Save changes
    return itinerary.save();
  }




  // Update an intercity transportation cost
  async updateTransportCost(
    itineraryId: string,
    transportCostId: string,
    ownerId: string,
    updateDto: UpdateTransportCostDto,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (!Types.ObjectId.isValid(transportCostId)) {
      throw new BadRequestException('Invalid transportation cost ID');
    }

    const transportCost = itinerary.transportCosts.find(
      (cost) => cost._id?.toString() === transportCostId,
    );

    if (!transportCost) {
      throw new NotFoundException('Transportation cost not found');
    }

    // Determine the final departure and destination cities
    const fromCity = (
      updateDto.fromCity ?? transportCost.fromCity
    ).trim();

    const toCity = (
      updateDto.toCity ?? transportCost.toCity
    ).trim();

    if (fromCity.toLowerCase() === toCity.toLowerCase()) {
      throw new BadRequestException(
        'Departure and destination cities must be different',
      );
    }

    // Update only provided fields
    if (updateDto.fromCity !== undefined) {
      transportCost.fromCity = fromCity;
    }

    if (updateDto.toCity !== undefined) {
      transportCost.toCity = toCity;
    }

    if (updateDto.transportMode !== undefined) {
      transportCost.transportMode = updateDto.transportMode;
    }

    if (updateDto.date !== undefined) {
      transportCost.date = new Date(updateDto.date);
    }

    if (updateDto.amount !== undefined) {
      transportCost.amount = updateDto.amount;
    }

    if (updateDto.currency !== undefined) {
      transportCost.currency = updateDto.currency.toUpperCase();
    }

    if (updateDto.description !== undefined) {
      transportCost.description = updateDto.description;
    }

    return itinerary.save();
  }





  
  // Delete an intercity transportation cost
  async removeTransportCost(
    itineraryId: string,
    transportCostId: string,
    ownerId: string,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (!Types.ObjectId.isValid(transportCostId)) {
      throw new BadRequestException('Invalid transportation cost ID');
    }

    const index = itinerary.transportCosts.findIndex(
      (cost) => cost._id?.toString() === transportCostId,
    );

    if (index === -1) {
      throw new NotFoundException('Transportation cost not found');
    }

    itinerary.transportCosts.splice(index, 1);

    await itinerary.save();

    return {
      message: 'Transportation cost deleted successfully',
    };
  }



  // ==========================================
  // GET PUBLIC ITINERARY BY ID
  // ==========================================

  async findPublicById(itineraryId: string) {
    if (!Types.ObjectId.isValid(itineraryId)) {
      throw new BadRequestException('Invalid itinerary ID');
    }

    const itinerary = await this.itineraryModel
      .findOne({
        _id: new Types.ObjectId(itineraryId),
        isPublic: true,
      })
      .select(
        'title country startDate days budgetEntries transportCosts createdAt',
      )
      .exec();

    if (!itinerary) {
      throw new NotFoundException('Public itinerary not found');
    }

    return itinerary;
  }


  
  // ITN: Search publicly shared itineraries
  async findPublicItineraries(country?: string) {
    const filter: Record<string, unknown> = {
      isPublic: true,
    };

    if (country?.trim()) {
      filter.country = {
        $regex: country.trim(),
        $options: 'i',
      };
    }

    const itineraries = await this.itineraryModel
      .find(filter)
      .select(
        'title country startDate days budgetEntries transportCosts createdAt',
      )
      .sort({ createdAt: -1 })
      .exec();

    return itineraries;
  }



  
  // ITN-15: Clone a public itinerary
  async clonePublicItinerary(
    itineraryId: string,
    ownerId: string,
  ) {
    // Validate IDs
    if (!Types.ObjectId.isValid(itineraryId)) {
      throw new BadRequestException('Invalid itinerary ID');
    }

    if (!Types.ObjectId.isValid(ownerId)) {
      throw new BadRequestException('Invalid user ID');
    }

    // Find the original itinerary, but only if public
    const original = await this.itineraryModel.findOne({
      _id: new Types.ObjectId(itineraryId),
      isPublic: true,
    }).exec();

    if (!original) {
      throw new NotFoundException(
        'Public itinerary not found',
      );
    }

    // Create a new independent itinerary
    const clonedItinerary = new this.itineraryModel({
      ownerId: new Types.ObjectId(ownerId),

      title: `${original.title} (Copy)`,
      country: original.country,
      startDate: original.startDate,

      // Cloned itineraries are private by default
      isPublic: false,

      // Copy days and activities without their original IDs
      days: original.days.map((day) => ({
        dayNumber: day.dayNumber,
        city: day.city,
        date: day.date,

        activities: day.activities.map((activity) => ({
  title: activity.title,
  description: activity.description,
  startTime: activity.startTime,
  images: (activity.images ?? []).map((image) => ({
    url: image.url,
    caption: image.caption,
  })),
})),
      })),

      // Copy budget entries
      budgetEntries: original.budgetEntries.map((entry) => ({
        category: entry.category,
        description: entry.description,
        amount: entry.amount,
        currency: entry.currency,
      })),

      // Copy transportation costs
      transportCosts: original.transportCosts.map((transport) => ({
        fromCity: transport.fromCity,
        toCity: transport.toCity,
        transportMode: transport.transportMode,
        date: transport.date,
        amount: transport.amount,
        currency: transport.currency,
        description: transport.description,
      })),
    });

    return clonedItinerary.save();
  }


  // ==========================================
  // ADD ACTIVITY IMAGE
  // ==========================================

  async addActivityImage(
    itineraryId: string,
    dayId: string,
    activityId: string,
    ownerId: string,
    dto: CreateActivityImageDto,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (
      !Types.ObjectId.isValid(dayId) ||
      !Types.ObjectId.isValid(activityId)
    ) {
      throw new BadRequestException('Invalid day or activity ID');
    }

    const day = itinerary.days.find(
      (item) => item._id?.toString() === dayId,
    );

    if (!day) {
      throw new NotFoundException('Day not found');
    }

    const activity = day.activities.find(
      (item) => item._id?.toString() === activityId,
    );

    if (!activity) {
      throw new NotFoundException('Activity not found');
    }

    if (!activity.images) {
      activity.images = [];
    }

    activity.images.push({
      url: dto.url,
      caption: dto.caption,
    });

    itinerary.markModified('days');
    await itinerary.save();

    return itinerary;
  }

  // ==========================================
  // REMOVE ACTIVITY IMAGE
  // ==========================================

  async removeActivityImage(
    itineraryId: string,
    dayId: string,
    activityId: string,
    imageId: string,
    ownerId: string,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    if (
      !Types.ObjectId.isValid(dayId) ||
      !Types.ObjectId.isValid(activityId) ||
      !Types.ObjectId.isValid(imageId)
    ) {
      throw new BadRequestException('Invalid day, activity, or image ID');
    }

    const day = itinerary.days.find(
      (item) => item._id?.toString() === dayId,
    );

    if (!day) {
      throw new NotFoundException('Day not found');
    }

    const activity = day.activities.find(
      (item) => item._id?.toString() === activityId,
    );

    if (!activity) {
      throw new NotFoundException('Activity not found');
    }

    const imageIndex = (activity.images ?? []).findIndex(
      (image) => image._id?.toString() === imageId,
    );

    if (imageIndex === -1) {
      throw new NotFoundException('Image not found');
    }

    activity.images.splice(imageIndex, 1);

    itinerary.markModified('days');
    await itinerary.save();

    return itinerary;
  }



  // Find an activity belonging to the logged-in user
  async findOwnedActivityContext(
    activityId: string,
    ownerId: string,
  ) {
    if (
      !Types.ObjectId.isValid(activityId) ||
      !Types.ObjectId.isValid(ownerId)
    ) {
      throw new BadRequestException(
        'Invalid activity or user ID',
      );
    }

    const itinerary = await this.itineraryModel.findOne({
      ownerId: new Types.ObjectId(ownerId),
      'days.activities._id': new Types.ObjectId(activityId),
    }).exec();

    if (!itinerary) {
      throw new NotFoundException('Activity not found');
    }

    const day = itinerary.days.find((item) =>
      item.activities.some(
        (activity) =>
          activity._id?.toString() === activityId,
      ),
    );

    if (!day?._id) {
      throw new NotFoundException('Activity day not found');
    }

    return {
      itineraryId: itinerary._id.toString(),
      dayId: day._id.toString(),
    };
  }



  // Find a budget entry belonging to the authenticated user
  async findOwnedBudgetContext(
    entryId: string,
    ownerId: string,
  ) {
    if (
      !Types.ObjectId.isValid(entryId) ||
      !Types.ObjectId.isValid(ownerId)
    ) {
      throw new BadRequestException('Invalid budget or user ID');
    }

    const itinerary = await this.itineraryModel.findOne({
      ownerId: new Types.ObjectId(ownerId),
      'budgetEntries._id': new Types.ObjectId(entryId),
    }).exec();

    if (!itinerary) {
      throw new NotFoundException('Budget entry not found');
    }

    return itinerary._id.toString();
  }

  // Find a transportation cost belonging to the authenticated user
  async findOwnedTransportContext(
    transportCostId: string,
    ownerId: string,
  ) {
    if (
      !Types.ObjectId.isValid(transportCostId) ||
      !Types.ObjectId.isValid(ownerId)
    ) {
      throw new BadRequestException(
        'Invalid transportation cost or user ID',
      );
    }

    const itinerary = await this.itineraryModel.findOne({
      ownerId: new Types.ObjectId(ownerId),
      'transportCosts._id': new Types.ObjectId(transportCostId),
    }).exec();

    if (!itinerary) {
      throw new NotFoundException(
        'Transportation cost not found',
      );
    }

    return itinerary._id.toString();
  }




  // Search available flights for an itinerary


async searchItineraryFlights(
  itineraryId: string,
  ownerId: string,
  searchDto: ItinerarySearchFlightsDto,
) {
  const itinerary = await this.findOne(itineraryId, ownerId);

  const departureDate =
    searchDto.departureDate ??
    itinerary.startDate.toISOString().slice(0, 10);

  const flightQuery: SearchFlightsDto = {
    tripType: searchDto.tripType ?? TripType.ONE_WAY,
    departureAirportCode: searchDto.departureAirportCode,
    arrivalAirportCode: searchDto.arrivalAirportCode,
    departureDate,
    returnDate: searchDto.returnDate,
    cabin: searchDto.cabin,
    adults: searchDto.adults ?? 1,
    children: searchDto.children ?? 0,
    infants: searchDto.infants ?? 0,
    minPrice: searchDto.minPrice,
    maxPrice: searchDto.maxPrice,
    sortBy: searchDto.sortBy ?? SearchSortBy.DEPARTURE,
    sortOrder: searchDto.sortOrder ?? SortOrder.ASC,
  };

  return this.flightsService.search(flightQuery);
}



// Search available hotels for an itinerary


async searchItineraryHotels(
  itineraryId: string,
  ownerId: string,
  searchDto: ItinerarySearchHotelsDto,
) {
  const itinerary = await this.findOne(itineraryId, ownerId);

  const checkIn =
    searchDto.checkIn ??
    itinerary.startDate.toISOString().slice(0, 10);

  const checkoutDate = new Date(itinerary.startDate);
  checkoutDate.setUTCDate(
    checkoutDate.getUTCDate() + Math.max(itinerary.days.length, 1),
  );

  const checkOut =
    searchDto.checkOut ??
    checkoutDate.toISOString().slice(0, 10);

  const hotelQuery: SearchHotelsDto = {
    city: searchDto.city ?? itinerary.days[0]?.city,
    country: searchDto.country ?? itinerary.country,
    checkIn,
    checkOut,
    guests: searchDto.guests ?? 1,
    numberOfRooms: searchDto.numberOfRooms ?? 1,
    minPrice: searchDto.minPrice,
    maxPrice: searchDto.maxPrice,
    minAverageRating: searchDto.minAverageRating,
    sortBy: searchDto.sortBy ?? 'pricePerNight',
    sortOrder: searchDto.sortOrder ?? 'asc',
    page: searchDto.page ?? 1,
    limit: searchDto.limit ?? 20,
  };

  return this.hotelsService.searchHotels(hotelQuery);
}




}
