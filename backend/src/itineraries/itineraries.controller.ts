
import {
  Controller,
  Get,
  Query,
} from '@nestjs/common';

import {
  ApiTags,
  ApiOperation,
  ApiQuery,
} from '@nestjs/swagger';

import { ItinerariesService } from './itineraries.service';

@ApiTags('Itineraries')
@Controller('itineraries')
export class ItinerariesController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  // ITN: Search publicly shared itineraries
  @Get('public')
  @ApiOperation({
    summary: 'Search publicly shared itineraries',
  })
  @ApiQuery({
    name: 'country',
    required: false,
    example: 'Italy',
    description: 'Filter itineraries by country',
  })
  findPublicItineraries(
    @Query('country') country?: string,
  ) {
    return this.itinerariesService.findPublicItineraries(
      country,
    );
  }
}
