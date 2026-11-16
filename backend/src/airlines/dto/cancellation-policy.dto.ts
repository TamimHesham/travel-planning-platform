import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNumber,
  IsNotEmpty,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CancellationPolicyTierDto {
  @IsInt()
  @Min(0)
  daysBeforeDeparture: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  refundPercentage: number;
}

export class UpsertCancellationPolicyDto {
  @IsNotEmpty()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CancellationPolicyTierDto)
  tiers: CancellationPolicyTierDto[];
}
