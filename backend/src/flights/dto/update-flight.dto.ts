import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class UpdateFlightDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9 -]+$/, {
    message: 'Flight number contains invalid characters',
  })
  flightNumber?: string;

  @IsOptional()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Departure airport must be a three-letter IATA code',
  })
  departureAirportCode?: string;

  @IsOptional()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Arrival airport must be a three-letter IATA code',
  })
  arrivalAirportCode?: string;

  @IsOptional()
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
    {
      message:
        'Departure local time must use YYYY-MM-DDTHH:mm format',
    },
  )
  departureLocalDateTime?: string;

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
