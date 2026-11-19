import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { AttractionsPageDto, AttractionsQueryDto, CitiesPageDto, CitiesQueryDto, CountriesPageDto, CurrenciesPageDto, ReferencePageQueryDto } from './reference-data.dto';
import {
  Controller,
  Get,
  Param,
  Query,
} from '@nestjs/common';

import { ReferenceDataService } from './reference-data.service';

@Controller('reference-data')
export class ReferenceDataController {
  constructor(
    private readonly referenceDataService: ReferenceDataService,
  ) {}

  @Get('countries')
  @ApiOperation({ summary: 'List supported countries (GEN-12)', description: 'Read-only official identifiers; fixed pages of 10 sorted by code.' })
  @ApiOkResponse({ type: CountriesPageDto })
  @ApiBadRequestResponse({ description: 'Invalid page or unknown filters' })
  countries(@Query() query: ReferencePageQueryDto) { return this.referenceDataService.listCountries(query); }

  @Get('cities')
  @ApiOperation({ summary: 'List supported cities (GEN-12)', description: 'Read-only, optionally filtered by countryCode; fixed pages of 10.' })
  @ApiOkResponse({ type: CitiesPageDto })
  @ApiBadRequestResponse({ description: 'Invalid page or country code' })
  cities(@Query() query: CitiesQueryDto) { return this.referenceDataService.listCities(query); }

  @Get('attractions')
  @ApiOperation({ summary: 'List supported attractions (GEN-12)', description: 'Read-only, optionally filtered by exact cityId; fixed pages of 10.' })
  @ApiOkResponse({ type: AttractionsPageDto })
  @ApiBadRequestResponse({ description: 'Invalid page or city identifier' })
  attractions(@Query() query: AttractionsQueryDto) { return this.referenceDataService.listAttractions(query); }

  @Get('currencies')
  @ApiOperation({ summary: 'List supported currency codes (GEN-12)', description: 'Distinct sorted currencies derived from country records; no separate currency collection. Fixed pages of 10.' })
  @ApiOkResponse({ type: CurrenciesPageDto })
  @ApiBadRequestResponse({ description: 'Invalid page or unknown filters' })
  currencies(@Query() query: ReferencePageQueryDto) { return this.referenceDataService.listSupportedCurrencies(query); }

  @Get('airports')
  findAllAirports(@Query() query: ReferencePageQueryDto) {
    return this.referenceDataService.listAirports(query);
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
