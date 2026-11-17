import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateFlightDto {
  @ApiProperty({ example: 'TP 123', maxLength: 20 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9 -]+$/, {
    message: 'Flight number contains invalid characters',
  })
  flightNumber: string;

  @ApiProperty({ example: 'CAI', description: 'Departure airport IATA code' })
  @IsString()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Departure airport must be a three-letter IATA code',
  })
  departureAirportCode: string;

  @ApiProperty({ example: 'LHR', description: 'Arrival airport IATA code' })
  @IsString()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Arrival airport must be a three-letter IATA code',
  })
  arrivalAirportCode: string;

  @ApiProperty({ example: '2026-12-15T09:30', description: 'Local time at departure airport' })
  @IsString()
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
    {
      message:
        'Departure local time must use YYYY-MM-DDTHH:mm format',
    },
  )
  departureLocalDateTime: string;

  @ApiProperty({ example: '2026-12-15T13:00', description: 'Local time at arrival airport' })
  @IsString()
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
    {
      message:
        'Arrival local time must use YYYY-MM-DDTHH:mm format',
    },
  )
  arrivalLocalDateTime: string;
}
