import { FileInterceptor } from '@nestjs/platform-express';
import { imageUploadOptions } from '../common/image-upload';

import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';

import {
  ApiCookieAuth,
  ApiConsumes,
  ApiBody,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type { Request } from 'express';

import { ItinerariesService } from './itineraries.service';
import { ItineraryAuthGuard } from './guards/itinerary-auth.guard';
import { UpdateActivityDto } from './dto/update-activity.dto';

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
  @UseInterceptors(FileInterceptor('file', imageUploadOptions))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: 'Upload a JPG or PNG activity image (ITN-12, GEN-08)' })
  async addImage(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file: Express.Multer.File,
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
      file,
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
