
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
import { UpdateTransportCostDto } from './dto/update-transport-cost.dto';

interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    role?: string;
  };
}

@ApiTags('Transportation Costs')
@ApiCookieAuth('access_token')
@UseGuards(ItineraryAuthGuard)
@Controller('transport-costs')
export class TransportCostsController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Patch(':id')
  @ApiOperation({ summary: 'Update transportation cost' })
  async update(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateTransportCostDto,
  ) {
    const ownerId = req.user.userId;

    const itineraryId =
      await this.itinerariesService.findOwnedTransportContext(
        id,
        ownerId,
      );

    return this.itinerariesService.updateTransportCost(
      itineraryId,
      id,
      ownerId,
      dto,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete transportation cost' })
  async remove(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const ownerId = req.user.userId;

    const itineraryId =
      await this.itinerariesService.findOwnedTransportContext(
        id,
        ownerId,
      );

    return this.itinerariesService.removeTransportCost(
      itineraryId,
      id,
      ownerId,
    );
  }
}
