
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import type { Request } from 'express';

import { ItinerariesService } from './itineraries.service';
import { ItineraryAuthGuard } from './guards/itinerary-auth.guard';

import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { CreateItineraryDayDto } from './dto/create-itinerary-day.dto';
import { UpdateItineraryDayDto } from './dto/update-itinerary-day.dto';
import { ReorderItineraryDaysDto } from './dto/reorder-itinerary-days.dto';
import { CreateActivityDto } from './dto/create-activity.dto';
import { UpdateActivityDto } from './dto/update-activity.dto';
import { CreateBudgetEntryDto } from './dto/create-budget-entry.dto';
import { UpdateBudgetEntryDto } from './dto/update-budget-entry.dto';
import { CreateTransportCostDto } from './dto/create-transport-cost.dto';
import { UpdateTransportCostDto } from './dto/update-transport-cost.dto';
import { CreateActivityImageDto } from './dto/create-activity-image.dto';
import { SearchFlightsDto } from '../flights/dto/search-flights.dto';
import { SearchHotelsDto } from '../hotels/dto/search-hotels.dto';
import { ItinerarySearchFlightsDto } from './dto/itinerary-search-flights.dto';
import { ItinerarySearchHotelsDto } from './dto/itinerary-search-hotels.dto';

interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    role?: string;
  };
}

// ==========================================
// PUBLIC ITINERARY ENDPOINTS
// No authentication required
// ==========================================

@ApiTags('Public Itineraries')
@Controller('itineraries/public')
export class PublicItinerariesController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Get('search')
  @ApiOperation({ summary: 'Search public itineraries' })
  @ApiQuery({ name: 'country', required: false })
  search(@Query('country') country?: string) {
    return this.itinerariesService.findPublicItineraries(country);
  }

  @Get()
  @ApiOperation({ summary: 'List public itineraries' })
  @ApiQuery({ name: 'country', required: false })
  findPublic(@Query('country') country?: string) {
    return this.itinerariesService.findPublicItineraries(country);
  }
}

// ==========================================
// PRIVATE ITINERARY ENDPOINTS
// Authentication required
// ==========================================

@ApiTags('Itineraries')
@ApiCookieAuth('access_token')
@UseGuards(ItineraryAuthGuard)
@Controller('itineraries')
export class ItinerariesController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  // ========================================
  // ITINERARY CRUD
  // ========================================

  @Post()
  @ApiOperation({ summary: 'Create itinerary' })
  create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateItineraryDto,
  ) {
    return this.itinerariesService.create(dto, req.user.userId);
  }

  @Get()
  @ApiOperation({ summary: 'List my itineraries' })
  findAll(@Req() req: AuthenticatedRequest) {
    return this.itinerariesService.findAll(req.user.userId);
  }

  // Register specific routes before :id routes

  @Get(':id/budget-summary')
  @ApiOperation({ summary: 'Get itinerary budget summary' })
  @ApiQuery({
    name: 'currency',
    required: false,
    example: 'USD',
  })
  getBudgetSummary(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Query('currency') currency: string = 'USD',
  ) {
    return this.itinerariesService.getBudgetSummary(
      id,
      req.user.userId,
      currency,
    );
  }

  @Post(':id/clone')
  @ApiOperation({ summary: 'Clone a public itinerary' })
  clone(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.clonePublicItinerary(
      id,
      req.user.userId,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get my itinerary by ID' })
  findOne(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.findOne(
      id,
      req.user.userId,
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update itinerary' })
  update(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateItineraryDto,
  ) {
    return this.itinerariesService.update(
      id,
      req.user.userId,
      dto,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete itinerary' })
  remove(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.remove(
      id,
      req.user.userId,
    );
  }

  // ========================================
  // DAY MANAGEMENT
  // ========================================

  @Post(':id/days')
  @ApiOperation({ summary: 'Add itinerary day' })
  addDay(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateItineraryDayDto,
  ) {
    return this.itinerariesService.addDay(
      id,
      req.user.userId,
      dto,
    );
  }

  @Patch(':id/days/reorder')
  @ApiOperation({ summary: 'Reorder itinerary days' })
  reorderDays(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: ReorderItineraryDaysDto,
  ) {
    return this.itinerariesService.reorderDays(
      id,
      req.user.userId,
      dto,
    );
  }

  @Patch(':id/days/:dayId')
  @ApiOperation({ summary: 'Update itinerary day' })
  updateDay(
    @Param('id') id: string,
    @Param('dayId') dayId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateItineraryDayDto,
  ) {
    return this.itinerariesService.updateDay(
      id,
      dayId,
      req.user.userId,
      dto,
    );
  }

  @Delete(':id/days/:dayId')
  @ApiOperation({ summary: 'Delete itinerary day' })
  removeDay(
    @Param('id') id: string,
    @Param('dayId') dayId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.removeDay(
      id,
      dayId,
      req.user.userId,
    );
  }

  // ========================================
  // ACTIVITY MANAGEMENT
  // ========================================

  @Post(':id/days/:dayId/activities')
  @ApiOperation({ summary: 'Add activity to day' })
  addActivity(
    @Param('id') id: string,
    @Param('dayId') dayId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateActivityDto,
  ) {
    return this.itinerariesService.addActivity(
      id,
      dayId,
      req.user.userId,
      dto,
    );
  }

  @Patch(':id/days/:dayId/activities/:activityId')
  @ApiOperation({ summary: 'Update activity' })
  updateActivity(
    @Param('id') id: string,
    @Param('dayId') dayId: string,
    @Param('activityId') activityId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateActivityDto,
  ) {
    return this.itinerariesService.updateActivity(
      id,
      dayId,
      activityId,
      req.user.userId,
      dto,
    );
  }

  @Delete(':id/days/:dayId/activities/:activityId')
  @ApiOperation({ summary: 'Delete activity' })
  removeActivity(
    @Param('id') id: string,
    @Param('dayId') dayId: string,
    @Param('activityId') activityId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.removeActivity(
      id,
      dayId,
      activityId,
      req.user.userId,
    );
  }

  // ========================================
  // BUDGET MANAGEMENT
  // ========================================

  @Post(':id/budgets')
  @ApiOperation({ summary: 'Add budget expense' })
  addBudget(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateBudgetEntryDto,
  ) {
    return this.itinerariesService.addBudgetEntry(
      id,
      req.user.userId,
      dto,
    );
  }

  @Patch(':id/budgets/:entryId')
  @ApiOperation({ summary: 'Update budget expense' })
  updateBudget(
    @Param('id') id: string,
    @Param('entryId') entryId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateBudgetEntryDto,
  ) {
    return this.itinerariesService.updateBudgetEntry(
      id,
      entryId,
      req.user.userId,
      dto,
    );
  }

  @Delete(':id/budgets/:entryId')
  @ApiOperation({ summary: 'Delete budget expense' })
  removeBudget(
    @Param('id') id: string,
    @Param('entryId') entryId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.removeBudgetEntry(
      id,
      entryId,
      req.user.userId,
    );
  }

  // ========================================
  // TRANSPORTATION COSTS
  // ========================================

  @Post(':id/transport-costs')
  @ApiOperation({ summary: 'Add transport cost' })
  addTransport(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateTransportCostDto,
  ) {
    return this.itinerariesService.addTransportCost(
      id,
      req.user.userId,
      dto,
    );
  }

  @Patch(':id/transport-costs/:costId')
  @ApiOperation({ summary: 'Update transport cost' })
  updateTransport(
    @Param('id') id: string,
    @Param('costId') costId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateTransportCostDto,
  ) {
    return this.itinerariesService.updateTransportCost(
      id,
      costId,
      req.user.userId,
      dto,
    );
  }

  @Delete(':id/transport-costs/:costId')
  @ApiOperation({ summary: 'Delete transport cost' })
  removeTransport(
    @Param('id') id: string,
    @Param('costId') costId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.removeTransportCost(
      id,
      costId,
      req.user.userId,
    );
  }
  

  // ==========================================
  // ACTIVITY IMAGE MANAGEMENT
  // ==========================================

  @Post(':id/days/:dayId/activities/:activityId/images')
  @ApiOperation({ summary: 'Add image to activity' })
  addActivityImage(
    @Param('id') id: string,
    @Param('dayId') dayId: string,
    @Param('activityId') activityId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateActivityImageDto,
  ) {
    return this.itinerariesService.addActivityImage(
      id,
      dayId,
      activityId,
      req.user.userId,
      dto,
    );
  }

  @Delete(':id/days/:dayId/activities/:activityId/images/:imageId')
  @ApiOperation({ summary: 'Remove image from activity' })
  removeActivityImage(
    @Param('id') id: string,
    @Param('dayId') dayId: string,
    @Param('activityId') activityId: string,
    @Param('imageId') imageId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.removeActivityImage(
      id,
      dayId,
      activityId,
      imageId,
      req.user.userId,
    );
  }



  @Get(':id')
  @ApiOperation({
    summary: 'Get a publicly shared itinerary by ID',
  })
  findPublicById(@Param('id') id: string) {
    return this.itinerariesService.findPublicById(id);
  }



  // ITN: Search flights for an itinerary
@Get(':id/flights')
@ApiOperation({ summary: 'Search flights for an itinerary' })
searchFlights(
  @Param('id') id: string,
  @Req() req: AuthenticatedRequest,
  @Query() query: ItinerarySearchFlightsDto,
) {
  return this.itinerariesService.searchItineraryFlights(
    id,
    req.user.userId,
    query,
  );
}

// ITN: Search hotels for an itinerary
@Get(':id/hotels')
@ApiOperation({ summary: 'Search hotels for an itinerary' })
searchHotels(
  @Param('id') id: string,
  @Req() req: AuthenticatedRequest,
  @Query() query: ItinerarySearchHotelsDto,
) {
  return this.itinerariesService.searchItineraryHotels(
    id,
    req.user.userId,
    query,
  );
}


}
