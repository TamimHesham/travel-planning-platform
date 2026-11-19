
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsArray,
  ArrayNotEmpty,
  ArrayUnique,
  IsNotEmpty,
  IsDateString,
  MaxLength,
} from 'class-validator';

export class CreateItineraryDto {
  @ApiProperty({
    example: 'Cairo and Paris',
    description: 'Name of the itinerary',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title: string;

  @ApiPropertyOptional({
    example: 'Egypt',
    description: 'Destination country',
  })
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  country?: string;

  @ApiPropertyOptional({ example: ['EG', 'FR'], type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  countries?: string[];

  @ApiProperty({
    example: '2026-12-10',
    description: 'Trip start date',
  })
  @IsDateString()
  startDate: string;
}
