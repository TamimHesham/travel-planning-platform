import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNumber, Max, Min } from 'class-validator';

export class CancellationTierDto {
  @ApiProperty({ example: 7, minimum: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  daysBeforeCheckIn: number;

  @ApiProperty({ example: 50, minimum: 0, maximum: 100 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  refundPercentage: number;
}
