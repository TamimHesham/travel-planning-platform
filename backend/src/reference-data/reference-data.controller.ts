import {
  Controller,
  Get,
  Param,
} from '@nestjs/common';

import { ReferenceDataService } from './reference-data.service';

@Controller()
export class ReferenceDataController {
  constructor(
    private readonly referenceDataService: ReferenceDataService,
  ) {}

  @Get('reference-data/airports')
  findAllAirports() {
    return this.referenceDataService.findAllAirports();
  }

  @Get('airports')
  findAllAirportsAtRequiredPath() {
    return this.referenceDataService.findAllAirports();
  }

  @Get('reference-data/airports/:iataCode')
  findAirportByIataCode(
    @Param('iataCode') iataCode: string,
  ) {
    return this.referenceDataService.findAirportByIataCode(
      iataCode,
    );
  }

  @Get('airports/:iataCode')
  findAirportByIataCodeAtRequiredPath(
    @Param('iataCode') iataCode: string,
  ) {
    return this.referenceDataService.findAirportByIataCode(iataCode);
  }
}
