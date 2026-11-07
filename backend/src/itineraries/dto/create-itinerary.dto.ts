
import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsDateString,
  MaxLength,
} from 'class-validator';

export class CreateItineraryDto {
  @ApiProperty({
    example: 'Italy Vacation',
    description: 'Name of the itinerary',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title: string;

  @ApiProperty({
    example: 'Italy',
    description: 'Destination country',
  })
  @IsString()
  @IsNotEmpty()
  country: string;

  @ApiProperty({
    example: '2026-12-10',
    description: 'Trip start date',
  })
  @IsDateString()
  startDate: string;
}
