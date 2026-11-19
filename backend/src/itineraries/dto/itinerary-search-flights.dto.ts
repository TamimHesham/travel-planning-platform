
import { PartialType } from '@nestjs/swagger';
import { SearchFlightsDto } from '../../flights/dto/search-flights.dto';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class ItinerarySearchFlightsDto extends PartialType(
  SearchFlightsDto,
) {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Za-z]{3}$/)
  declare departureAirportCode: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Za-z]{3}$/)
  declare arrivalAirportCode: string;
}
