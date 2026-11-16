import {
  Controller,
  Get,
  Param,
} from '@nestjs/common';

import { ReferenceDataService } from './reference-data.service';

@Controller('reference-data')
export class ReferenceDataController {
  constructor(
    private readonly referenceDataService: ReferenceDataService,
  ) {}

  @Get('airports')
  findAllAirports() {
    return this.referenceDataService.findAllAirports();
  }

  @Get('airports/:iataCode')
  findAirportByIataCode(
    @Param('iataCode') iataCode: string,
  ) {
    return this.referenceDataService.findAirportByIataCode(
      iataCode,
    );
  }
}
