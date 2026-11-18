import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import { CabinCategory } from '../schemas/flight.schema';

export class CreateCabinInventoryDto {
  @ApiProperty({ enum: CabinCategory })
  @IsEnum(CabinCategory)
  category: CabinCategory;

  @ApiProperty({ minimum: 1, example: 120 })
  @IsInt()
  @Min(1)
  totalSeats: number;

  @ApiProperty({ minimum: 0.01, example: 250 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  price: number;

  @ApiProperty({ pattern: '^[A-Za-z]{3}$', example: 'EGP' })
  @IsString()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Currency must be a three-letter ISO code',
  })
  currency: string;

  @ApiProperty({ minimum: 0, example: 23, description: 'Maximum weight in kilograms per free checked bag' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  freeBaggageAllowanceKg: number;

  @ApiProperty({ minimum: 0, example: 1, description: 'Number of free checked bags per passenger' })
  @IsInt()
  @Min(0)
  freeBaggageAllowanceBags: number;

  @ApiProperty({ minimum: 0.01, example: 15 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  extraBaggagePrice: number;

  @ApiProperty({ minimum: 0, example: 2 })
  @IsInt()
  @Min(0)
  maxExtraBagsPerPassenger: number;
}

export class UpdateCabinInventoryDto {
  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  totalSeats?: number;

  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  price?: number;

  @ApiPropertyOptional({ pattern: '^[A-Za-z]{3}$' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Currency must be a three-letter ISO code',
  })
  currency?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  freeBaggageAllowanceKg?: number;

  @ApiPropertyOptional({ minimum: 0, description: 'Number of free checked bags per passenger' })
  @IsOptional()
  @IsInt()
  @Min(0)
  freeBaggageAllowanceBags?: number;

  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  extraBaggagePrice?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  maxExtraBagsPerPassenger?: number;
}
