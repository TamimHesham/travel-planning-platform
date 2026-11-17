import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateFlightDto {
  @ApiPropertyOptional({ example: 'TP 123', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9 -]+$/, {
    message: 'Flight number contains invalid characters',
  })
  flightNumber?: string;

  @ApiPropertyOptional({ example: 'CAI' })
  @IsOptional()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Departure airport must be a three-letter IATA code',
  })
  departureAirportCode?: string;

  @ApiPropertyOptional({ example: 'LHR' })
  @IsOptional()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Arrival airport must be a three-letter IATA code',
  })
  arrivalAirportCode?: string;

  @ApiPropertyOptional({ example: '2026-12-15T09:30' })
  @IsOptional()
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
    {
      message:
        'Departure local time must use YYYY-MM-DDTHH:mm format',
    },
  )
  departureLocalDateTime?: string;

  @ApiPropertyOptional({ example: '2026-12-15T13:00' })
  @IsOptional()
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
    {
      message:
        'Arrival local time must use YYYY-MM-DDTHH:mm format',
    },
  )
  arrivalLocalDateTime?: string;
}
