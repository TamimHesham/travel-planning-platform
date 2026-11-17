import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNumber, Min } from 'class-validator';

export class UpsertBaggagePolicyDto {
  @ApiProperty({ minimum: 0.01, example: 15 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  extraBaggagePrice: number;

  @ApiProperty({ minimum: 0, example: 2 })
  @IsInt()
  @Min(0)
  maxExtraBagsPerPassenger: number;
}
