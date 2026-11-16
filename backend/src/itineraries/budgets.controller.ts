
import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type { Request } from 'express';

import { ItinerariesService } from './itineraries.service';
import { ItineraryAuthGuard } from './guards/itinerary-auth.guard';
import { UpdateBudgetEntryDto } from './dto/update-budget-entry.dto';

interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    role?: string;
  };
}

@ApiTags('Budgets')
@ApiCookieAuth('access_token')
@UseGuards(ItineraryAuthGuard)
@Controller('budgets')
export class BudgetsController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Patch(':id')
  @ApiOperation({ summary: 'Update a budget entry' })
  async update(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateBudgetEntryDto,
  ) {
    const ownerId = req.user.userId;

    const itineraryId =
      await this.itinerariesService.findOwnedBudgetContext(
        id,
        ownerId,
      );

    return this.itinerariesService.updateBudgetEntry(
      itineraryId,
      id,
      ownerId,
      dto,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a budget entry' })
  async remove(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const ownerId = req.user.userId;

    const itineraryId =
      await this.itinerariesService.findOwnedBudgetContext(
        id,
        ownerId,
      );

    return this.itinerariesService.removeBudgetEntry(
      itineraryId,
      id,
      ownerId,
    );
  }
}
