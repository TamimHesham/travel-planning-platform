
import {
  IsEnum,
  IsMongoId,
  IsString,
  IsNotEmpty,
  IsNumber,
  IsDateString,
  IsOptional,
  Min,
  MaxLength,
  Matches,
} from 'class-validator';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { TransportMode } from '../schemas/itinerary.schema';

export class CreateTransportCostDto {
  @ApiProperty({ example: 'Rome' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fromCity: string;

  @ApiProperty({ example: 'Florence' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  toCity: string;

  @ApiProperty({ enum: TransportMode })
  @IsEnum(TransportMode)
  transportMode: TransportMode;

  @ApiProperty({ example: '2026-11-12' })
  @IsOptional()
  @IsDateString()
  date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  dayId?: string;

  @ApiProperty({ example: 45, minimum: 0 })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiProperty({ example: 'EUR' })
  @IsString()
  @Matches(/^[A-Za-z]{3}$/)
  currency: string;

  @ApiPropertyOptional({ example: 'High-speed train' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;
}
