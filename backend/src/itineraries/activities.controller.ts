
import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Post,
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
import { UpdateActivityDto } from './dto/update-activity.dto';
import { CreateActivityImageDto } from './dto/create-activity-image.dto';

interface AuthenticatedRequest extends Request {
  user: {
    userId: string;
    role?: string;
  };
}

@ApiTags('Activities')
@ApiCookieAuth('access_token')
@UseGuards(ItineraryAuthGuard)
@Controller('activities')
export class ActivitiesController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Patch(':id')
  @ApiOperation({ summary: 'Update activity' })
  async update(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateActivityDto,
  ) {
    const ownerId = req.user.userId;

    const context =
      await this.itinerariesService.findOwnedActivityContext(
        id,
        ownerId,
      );

    return this.itinerariesService.updateActivity(
      context.itineraryId,
      context.dayId,
      id,
      ownerId,
      dto,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete activity' })
  async remove(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const ownerId = req.user.userId;

    const context =
      await this.itinerariesService.findOwnedActivityContext(
        id,
        ownerId,
      );

    return this.itinerariesService.removeActivity(
      context.itineraryId,
      context.dayId,
      id,
      ownerId,
    );
  }

  @Post(':id/images')
  @ApiOperation({ summary: 'Add image to activity' })
  async addImage(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateActivityImageDto,
  ) {
    const ownerId = req.user.userId;

    const context =
      await this.itinerariesService.findOwnedActivityContext(
        id,
        ownerId,
      );

    return this.itinerariesService.addActivityImage(
      context.itineraryId,
      context.dayId,
      id,
      ownerId,
      dto,
    );
  }

  @Delete(':id/images/:imageId')
  @ApiOperation({ summary: 'Delete activity image' })
  async removeImage(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const ownerId = req.user.userId;

    const context =
      await this.itinerariesService.findOwnedActivityContext(
        id,
        ownerId,
      );

    return this.itinerariesService.removeActivityImage(
      context.itineraryId,
      context.dayId,
      id,
      imageId,
      ownerId,
    );
  }
}
