import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CabinCategory } from '../schemas/flight.schema';

export enum TripType {
  ONE_WAY = 'one_way',
  ROUND_TRIP = 'round_trip',
}

export enum SearchSortBy {
  PRICE = 'price',
  DURATION = 'duration',
  DEPARTURE = 'departure',
}

export enum SortOrder {
  ASC = 'asc',
  DESC = 'desc',
}

export class SearchFlightsDto {
  @IsString()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Departure airport must be a three-letter IATA code',
  })
  departureAirportCode: string;

  @IsString()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Arrival airport must be a three-letter IATA code',
  })
  arrivalAirportCode: string;

  @IsDateString(
    {},
    { message: 'Departure date must be a valid ISO date' },
  )
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Departure date must use YYYY-MM-DD local-date format',
  })
  departureDate: string;

  @IsOptional()
  @IsEnum(TripType)
  tripType: TripType = TripType.ONE_WAY;

  @IsOptional()
  @IsDateString(
    {},
    { message: 'Return date must be a valid ISO date' },
  )
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Return date must use YYYY-MM-DD local-date format',
  })
  returnDate?: string;

  @IsOptional()
  @IsEnum(CabinCategory)
  cabin?: CabinCategory;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  adults = 1;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  children = 0;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  infants = 0;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Type(() => Number)
  minPrice?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Type(() => Number)
  maxPrice?: number;

  @IsOptional()
  @IsEnum(SearchSortBy)
  sortBy: SearchSortBy = SearchSortBy.DEPARTURE;

  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder: SortOrder = SortOrder.ASC;
}
