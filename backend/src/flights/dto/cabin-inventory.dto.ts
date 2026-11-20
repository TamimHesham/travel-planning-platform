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
  @IsEnum(CabinCategory)
  category: CabinCategory;

  @IsInt()
  @Min(1)
  totalSeats: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  price: number;

  @IsString()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Currency must be a three-letter ISO code',
  })
  currency: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  freeBaggageAllowanceKg: number;

  @IsInt()
  @Min(0)
  freeBaggageAllowanceBags: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  extraBaggagePrice: number;

  @IsInt()
  @Min(0)
  maxExtraBagsPerPassenger: number;

}

export class UpdateCabinInventoryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  totalSeats?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  price?: number;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z]{3}$/, {
    message: 'Currency must be a three-letter ISO code',
  })
  currency?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  freeBaggageAllowanceKg?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  freeBaggageAllowanceBags?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  extraBaggagePrice?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxExtraBagsPerPassenger?: number;

}
