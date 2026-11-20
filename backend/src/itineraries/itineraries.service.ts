import { join, resolve } from 'node:path';
import { stat, unlink } from 'node:fs/promises';
import { storeImage } from '../common/image-upload';
import { PublicItinerarySearchDto } from './dto/public-itinerary-search.dto';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { UsersService } from '../users/users.service';
import type { ContentViewer } from '../blog/auth-bridge';
import { UserRole } from '../users/schemas/user.schema';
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

const ACTIVITY_IMAGES = resolve('uploads/activities');
const ACTIVITY_MEDIA = '/api/itineraries/public/media/';
@Injectable()
export class ItinerariesService {
  constructor(
  @InjectModel(Itinerary.name)
  private readonly itineraryModel: Model<ItineraryDocument>,

  private readonly exchangeRateService: ExchangeRateService,

  private readonly flightsService: FlightsService,

  private readonly hotelsService: HotelsService,
  private readonly referenceData: ReferenceDataService,
  private readonly users: UsersService,
) {}

  // ITN-01: Create a new itinerary
  async create(
    createItineraryDto: CreateItineraryDto,
    ownerId: string,
  ) {
    const countries = await this.resolveCountries(createItineraryDto);
    const itinerary = new this.itineraryModel({
      title: createItineraryDto.title,
      country: countries[0].name,
      countries: countries.map(({ code }) => code),
      startDate: new Date(createItineraryDto.startDate),
      isPublic: false,
      ownerId: new Types.ObjectId(ownerId),
    });

    return itinerary.save();
  }

  
  private async resolveCountries(dto: Pick<CreateItineraryDto, 'countries' | 'country'>) {
    const requested = dto.countries ?? (dto.country ? [dto.country] : []);
    if (!requested.length) throw new BadRequestException('Select at least one country');
    const countries = await Promise.all(requested.map((value) => this.referenceData.resolveCountry(value)));
    if (new Set(countries.map(({ code }) => code)).size !== countries.length) {
      throw new BadRequestException('Countries must be unique');
    }
    return countries;
  }

  private async itineraryCountryCodes(itinerary: Itinerary) {
    return itinerary.countries?.length ? itinerary.countries
      : [(await this.referenceData.resolveCountry(itinerary.country)).code];
  }

  private associateLegacyTransport(itinerary: Itinerary) {
    for (const transport of itinerary.transportCosts) {
      if (transport.dayId) continue;
      transport.dayId = itinerary.days.find((day) =>
        day.date.toISOString().slice(0, 10) === transport.date.toISOString().slice(0, 10),
      )?._id;
    }
  }

  private syncTransportDates(itinerary: Itinerary) {
    for (const transport of itinerary.transportCosts) {
      const day = itinerary.days.find((item) => transport.dayId && String(item._id) === String(transport.dayId));
      if (day) transport.date = day.date;
    }
  }

  private cityGroups(itinerary: Itinerary) {
    const groups: typeof itinerary.days[] = [];
    for (const day of itinerary.days) {
      const last = groups.at(-1);
      if (last && (last[0].cityId ?? last[0].city) === (day.cityId ?? day.city)) last.push(day);
      else groups.push([day]);
    }
    return groups;
  }

  private expenseDay(itinerary: Itinerary, dayId?: string, date?: string) {
    const day = itinerary.days.find((item) => dayId
      ? String(item._id) === dayId
      : date && item.date.toISOString().slice(0, 10) === date.slice(0, 10));
    if (!day?._id) throw new BadRequestException('Select a day in this itinerary');
    return day;
  }

  // ITN-03: Retrieve all itineraries belonging to a user
  async findAll(ownerId: string, page = 1) {
    if (!Types.ObjectId.isValid(ownerId) || !Number.isSafeInteger(page) || page < 1) {
      throw new BadRequestException('Invalid user ID or page');
    }
    const filter = { ownerId: new Types.ObjectId(ownerId) };
    const [items, total] = await Promise.all([
      this.itineraryModel.find(filter).sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * 10).limit(10).exec(),
      this.itineraryModel.countDocuments(filter).exec(),
    ]);
    return { items, total, page, pageSize: 10, totalPages: Math.ceil(total / 10) };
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

  if (updateItineraryDto.countries !== undefined || updateItineraryDto.country !== undefined) {
    const countries = await this.resolveCountries(updateItineraryDto);
    const codes = countries.map(({ code }) => code);
    for (const day of itinerary.days) {
      await this.referenceData.resolveCity(day.cityId ?? day.city, codes);
    }
    itinerary.country = countries[0].name;
    itinerary.countries = codes;
  }

  if (updateItineraryDto.isPublic !== undefined) {
    itinerary.isPublic = updateItineraryDto.isPublic;
  }

  if (updateItineraryDto.startDate !== undefined) {
    const newStartDate = new Date(updateItineraryDto.startDate);

    if (Number.isNaN(newStartDate.getTime())) {
      throw new BadRequestException('Invalid start date');
    }

    this.associateLegacyTransport(itinerary);
    itinerary.startDate = newStartDate;

    itinerary.days.forEach((day, index) => {
      day.dayNumber = index + 1;

      const date = new Date(newStartDate);
      date.setUTCDate(date.getUTCDate() + index);

      day.date = date;
    });

    this.syncTransportDates(itinerary);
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

    if (itinerary.days.length >= 60) throw new BadRequestException('An itinerary can contain at most 60 days');
    const city = await this.referenceData.resolveCity(createDayDto.city, await this.itineraryCountryCodes(itinerary));

    // Calculate the next day number
    const dayNumber = itinerary.days.length + 1;

    // Calculate the date automatically
    const date = new Date(itinerary.startDate);

    date.setUTCDate(date.getUTCDate() + dayNumber - 1);

    // Add the new day
   itinerary.days.push({
  dayNumber,
  city: city.name,
  cityId: city.city_id,
  notes: createDayDto.notes,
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
      const city = await this.referenceData.resolveCity(updateDayDto.city, await this.itineraryCountryCodes(itinerary));
      day.city = city.name;
      day.cityId = city.city_id;
    }
    if (updateDayDto.notes !== undefined) day.notes = updateDayDto.notes;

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
    this.associateLegacyTransport(itinerary);
    const [removed] = itinerary.days.splice(dayIndex, 1);
    itinerary.budgetEntries = itinerary.budgetEntries.filter((entry) => String(entry.dayId) !== dayId);
    itinerary.transportCosts = itinerary.transportCosts.filter((cost) => cost.dayId
      ? String(cost.dayId) !== dayId
      : cost.date.toISOString().slice(0, 10) !== removed.date.toISOString().slice(0, 10));

    // Recalculate day numbers and dates
    itinerary.days.forEach((day, index) => {
      day.dayNumber = index + 1;

      const date = new Date(itinerary.startDate);
      date.setUTCDate(date.getUTCDate() + index);

      day.date = date;
    });

    this.syncTransportDates(itinerary);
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

    this.associateLegacyTransport(itinerary);
    // Recalculate day numbers and dates
    reorderedDays.forEach((day, index) => {
      day.dayNumber = index + 1;

      const date = new Date(itinerary.startDate);
      date.setUTCDate(date.getUTCDate() + index);

      day.date = date;
    });

    itinerary.days = reorderedDays;

    // Tell Mongoose the array was modified
    this.syncTransportDates(itinerary);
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
  cost: createActivityDto.cost ?? undefined,
  currency: await this.activityCurrency(createActivityDto.cost, createActivityDto.currency),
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
    if (updateActivityDto.cost !== undefined || updateActivityDto.currency !== undefined) {
      const cost = updateActivityDto.cost === undefined ? activity.cost : updateActivityDto.cost;
      activity.currency = await this.activityCurrency(cost, updateActivityDto.currency ?? activity.currency);
      activity.cost = cost ?? undefined;
    }

    return itinerary.save();
  }


  private async activityCurrency(cost?: number | null, currency?: string) {
    if (cost == null) return undefined;
    if (!currency) throw new BadRequestException('Activity cost requires a currency');
    return this.referenceData.requireSupportedCurrency(currency);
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
      dayId: this.expenseDay(itinerary, createBudgetEntryDto.dayId)._id,
      category: createBudgetEntryDto.category,
      description: createBudgetEntryDto.description,
      amount: createBudgetEntryDto.amount,
      currency: await this.referenceData.requireSupportedCurrency(createBudgetEntryDto.currency),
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
    if (updateBudgetEntryDto.dayId !== undefined) entry.dayId = this.expenseDay(itinerary, updateBudgetEntryDto.dayId)._id;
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
      entry.currency = await this.referenceData.requireSupportedCurrency(updateBudgetEntryDto.currency);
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
    targetCurrency?: string,
  ) {
    const itinerary = await this.findOne(itineraryId, ownerId);

    const owner = targetCurrency ? undefined : await this.users.findById(ownerId);
    const target = await this.referenceData.requireSupportedCurrency(targetCurrency ?? owner?.preferredCurrency ?? 'USD');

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

    const dayAmounts = new Map<string, Record<string, number>>();
    // Helper to add an expense to the totals
    const addExpense = (
      category: string,
      amount: number,
      currency: string,
      dayId?: string,
    ) => {
      const normalizedCurrency = currency.toUpperCase();

      if (dayId) {
        const totals = dayAmounts.get(dayId) ?? {};
        totals[normalizedCurrency] = (totals[normalizedCurrency] ?? 0) + amount;
        dayAmounts.set(dayId, totals);
      }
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
        entry.dayId?.toString(),
      );
    }

    // 2. Include intercity transportation costs
    for (const transport of itinerary.transportCosts) {
      addExpense(
        'intercity_transportation',
        transport.amount,
        transport.currency,
        String(transport.dayId ?? itinerary.days.find((day) =>
          day.date.toISOString().slice(0, 10) === transport.date.toISOString().slice(0, 10))?._id ?? ''),
      );
    }

    for (const day of itinerary.days) {
      for (const activity of day.activities) {
        if (activity.cost != null && activity.currency) addExpense('activities', activity.cost, activity.currency, String(day._id));
      }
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

    const dayTotals = itinerary.days.map((day) => ({
      dayId: String(day._id),
      dayNumber: day.dayNumber,
      city: day.city,
      date: day.date,
      total: Object.entries(dayAmounts.get(String(day._id)) ?? {}).reduce(
        (sum, [currency, amount]) => sum + amount * exchangeRates[currency].rate, 0,
      ),
    }));
    const cityGroups = this.cityGroups(itinerary).map((group) => ({
      city: group[0].city,
      firstDayId: String(group[0]._id),
      dayCount: group.length,
      subtotal: Number(group.reduce((sum, day) => sum + dayTotals[day.dayNumber - 1].total, 0).toFixed(2)),
    }));
    return {
      itineraryId: itinerary._id.toString(),
      dayTotals: dayTotals.map((day) => ({ ...day, total: Number(day.total.toFixed(2)) })),
      cityGroups,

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

    const day = this.expenseDay(itinerary, createTransportCostDto.dayId, createTransportCostDto.date);
    // Add transportation cost
    itinerary.transportCosts.push({
      dayId: day._id,
      fromCity: createTransportCostDto.fromCity,
      toCity: createTransportCostDto.toCity,
      transportMode: createTransportCostDto.transportMode,
      date: day.date,
      amount: createTransportCostDto.amount,
      currency: await this.referenceData.requireSupportedCurrency(createTransportCostDto.currency),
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

    if (updateDto.date !== undefined || updateDto.dayId !== undefined) {
      const day = this.expenseDay(itinerary, updateDto.dayId, updateDto.date);
      transportCost.dayId = day._id;
      transportCost.date = day.date;
    }

    if (updateDto.amount !== undefined) {
      transportCost.amount = updateDto.amount;
    }

    if (updateDto.currency !== undefined) {
      transportCost.currency = await this.referenceData.requireSupportedCurrency(updateDto.currency);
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

  async findPublicById(itineraryId: string, viewer?: ContentViewer) {
    if (!Types.ObjectId.isValid(itineraryId)) {
      throw new BadRequestException('Invalid itinerary ID');
    }

    const publicItinerary = { isPublic: true, isHidden: { $ne: true } };
    const visibility = viewer?.role === UserRole.ADMIN
      ? { $or: [publicItinerary, { isHidden: true }] }
      : viewer
        ? { $or: [publicItinerary, { isPublic: true, ownerId: new Types.ObjectId(viewer.userId) }] }
        : publicItinerary;
    const itinerary = await this.itineraryModel
      .findOne({ _id: new Types.ObjectId(itineraryId), ...visibility })
      .select(
        'title country countries ownerId originalAuthorId startDate days budgetEntries transportCosts createdAt',
      )
      .exec();

    if (!itinerary) {
      throw new NotFoundException('Public itinerary not found');
    }

    const author = await this.users.findById(String(itinerary.ownerId));
    return {
      ...itinerary.toObject(),
      author: author ? { id: author._id, firstName: author.firstName, lastName: author.lastName } : null,
    };
  }


  
  // ITN: Search publicly shared itineraries
  async findPublicItineraries(query: PublicItinerarySearchDto) {
    const page = query.page ?? 1;
    const min = query.minDays ?? 0;
    const max = query.maxDays ?? 60;
    if (min > max) throw new BadRequestException('Minimum duration exceeds maximum duration');
    const literal = (value: string) => new RegExp(value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const conditions: Record<string, unknown>[] = [];
    if (query.country?.trim()) {
      const country = await this.referenceData.resolveCountry(query.country);
      conditions.push({ $or: [{ countries: country.code }, { country: country.name }] });
    }
    if (query.city?.trim()) {
      conditions.push({ $or: [{ 'days.city': literal(query.city) }, { 'days.cityId': query.city }] });
    }
    if (query.q?.trim()) {
      const pattern = literal(query.q);
      const countryCodes = await this.referenceData.searchCountryCodes(pattern);
      conditions.push({ $or: [
        { title: pattern }, { country: pattern }, { countries: { $in: countryCodes } }, { 'days.city': pattern },
      ] });
    }
    if (query.minDays !== undefined || query.maxDays !== undefined) {
      const duration = { $size: { $ifNull: ['$days', []] } };
      conditions.push({ $expr: { $and: [{ $gte: [duration, min] }, { $lte: [duration, max] }] } });
    }
    const filter = {
      isPublic: true,
      isHidden: { $ne: true },
      ...(conditions.length ? { $and: conditions } : {}),
    };
    const [items, total] = await Promise.all([
      this.itineraryModel.find(filter)
        .select('title country countries ownerId originalAuthorId startDate days createdAt')
        .populate('ownerId', 'firstName lastName').sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * 10).limit(10).exec(),
      this.itineraryModel.countDocuments(filter).exec(),
    ]);
    return { items, total, page, pageSize: 10, totalPages: Math.ceil(total / 10) };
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
      isHidden: { $ne: true },
    }).exec();

    if (!original) {
      throw new NotFoundException(
        'Public itinerary not found',
      );
    }

    // Create a new independent itinerary
    const clonedDays = new Map(original.days.map((day) => [String(day._id), new Types.ObjectId()]));
    const clonedItinerary = new this.itineraryModel({
      ownerId: new Types.ObjectId(ownerId),

      title: `${original.title.slice(0, 93)} (Copy)`,
      originalAuthorId: original.originalAuthorId ?? original.ownerId,
      countries: original.countries,
      country: original.country,
      startDate: original.startDate,

      // Cloned itineraries are private by default
      isPublic: false,

      // Copy days and activities without their original IDs
      days: original.days.map((day) => ({
        _id: clonedDays.get(String(day._id)),
        cityId: day.cityId,
        notes: day.notes,
        dayNumber: day.dayNumber,
        city: day.city,
        date: day.date,

        activities: day.activities.map((activity) => ({
  title: activity.title,
  description: activity.description,
  startTime: activity.startTime,
  cost: activity.cost,
  currency: activity.currency,
  images: (activity.images ?? []).map((image) => ({
    url: image.url,
    caption: image.caption,
  })),
})),
      })),

      // Copy budget entries
      budgetEntries: original.budgetEntries.map((entry) => ({
        dayId: clonedDays.get(String(entry.dayId)),
        category: entry.category,
        description: entry.description,
        amount: entry.amount,
        currency: entry.currency,
      })),

      // Copy transportation costs
      transportCosts: original.transportCosts.map((transport) => ({
        dayId: clonedDays.get(String(transport.dayId)),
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
    file?: Express.Multer.File,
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

    if (activity.images.length >= 5) {
      throw new BadRequestException('An activity can have at most five images');
    }
    const filename = await storeImage(ACTIVITY_IMAGES, file);
    activity.images.push({ url: ACTIVITY_MEDIA + filename });
    try {
      return await itinerary.save();
    } catch (error) {
      await unlink(join(ACTIVITY_IMAGES, filename)).catch(() => undefined);
      throw error;
    }
  }

  async getActivityImage(filename: string, viewer?: ContentViewer) {
    if (!/^[a-f0-9-]{36}\.(jpg|png)$/.test(filename)) throw new NotFoundException('Image not found');
    const publicItinerary = { isPublic: true, isHidden: { $ne: true } };
    const visible = viewer
      ? { $or: [
          publicItinerary,
          { ownerId: new Types.ObjectId(viewer.userId) },
          ...(viewer.role === UserRole.ADMIN ? [{ isHidden: true }] : []),
        ] }
      : publicItinerary;
    const path = join(ACTIVITY_IMAGES, filename);
    if (!await this.itineraryModel.exists({
      ...visible, 'days.activities.images.url': ACTIVITY_MEDIA + filename,
    }) || !await stat(path).then((file) => file.isFile()).catch(() => false)) {
      throw new NotFoundException('Image not found');
    }
    return path;
  }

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

  const firstDay = itinerary.days[0];
  if (!firstDay) throw new BadRequestException('Add an itinerary day before searching flights');
  const city = await this.referenceData.resolveCity(firstDay.cityId ?? firstDay.city, await this.itineraryCountryCodes(itinerary));
  const airports = await this.referenceData.findAirportsForCity(city.city_id, city.country_code);
  const destination = searchDto.arrivalAirportCode?.toUpperCase();
  if (destination && !airports.some(({ iataCode }) => iataCode === destination)) {
    throw new BadRequestException('Arrival airport must serve the city of the first day');
  }
  const origin = searchDto.departureAirportCode.toUpperCase();
  const tripType = searchDto.tripType ?? TripType.ONE_WAY;
  const departureDate = searchDto.departureDate ?? itinerary.startDate.toISOString().slice(0, 10);
  const returnDate = searchDto.returnDate ?? (tripType === TripType.ROUND_TRIP
    ? itinerary.days.at(-1)!.date.toISOString().slice(0, 10)
    : undefined);

  const flightQuery: SearchFlightsDto = {
    tripType,
    departureAirportCode: origin,
    arrivalAirportCode: '',
    departureDate,
    returnDate,
    cabin: searchDto.cabin,
    adults: searchDto.adults ?? 1,
    children: searchDto.children ?? 0,
    infants: searchDto.infants ?? 0,
    minPrice: searchDto.minPrice,
    maxPrice: searchDto.maxPrice,
    page: searchDto.page,
    sortBy: searchDto.sortBy ?? SearchSortBy.DEPARTURE,
    sortOrder: searchDto.sortOrder ?? SortOrder.ASC,
  };

  const results = await Promise.all(airports
    .filter(({ iataCode }) => iataCode !== origin && (!destination || iataCode === destination))
    .map(({ iataCode }) => this.flightsService.search({ ...flightQuery, arrivalAirportCode: iataCode })));
  return { tripType, results };
}



// Search available hotels for an itinerary


async searchItineraryHotels(
  itineraryId: string,
  ownerId: string,
  searchDto: ItinerarySearchHotelsDto,
) {
  const itinerary = await this.findOne(itineraryId, ownerId);

  const groups = this.cityGroups(itinerary);
  const group = searchDto.firstDayId
    ? groups.find((item) => String(item[0]._id) === searchDto.firstDayId)
    : groups[0];
  if (!group) throw new BadRequestException('Select an itinerary city group by its first day');
  const city = await this.referenceData.resolveCity(group[0].cityId ?? group[0].city, await this.itineraryCountryCodes(itinerary));
  const country = await this.referenceData.resolveCountry(city.country_code);
  const checkIn = group[0].date.toISOString().slice(0, 10);
  const checkoutDate = new Date(group.at(-1)!.date);
  checkoutDate.setUTCDate(checkoutDate.getUTCDate() + 1);
  const checkOut = checkoutDate.toISOString().slice(0, 10);

  const hotelQuery: SearchHotelsDto = {
    city: city.name,
    country: country.name,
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
    limit: 10,
  };

  return this.hotelsService.searchHotels(hotelQuery);
}




}
