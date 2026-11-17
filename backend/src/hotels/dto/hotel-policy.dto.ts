import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CancellationTierDto } from './cancellation-tier.dto';

export class HotelPolicyDto {
  @ApiProperty({ example: '15:00', description: '24-hour local time' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  checkInTime: string;

  @ApiProperty({ example: '11:00', description: '24-hour local time' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  checkOutTime: string;

  @ApiProperty({
    type: [CancellationTierDto],
    example: [
      { daysBeforeCheckIn: 7, refundPercentage: 100 },
      { daysBeforeCheckIn: 0, refundPercentage: 0 },
    ],
  })
  @IsArray()
  @ArrayUnique((tier: CancellationTierDto) => tier.daysBeforeCheckIn)
  @ValidateNested({ each: true })
  @Type(() => CancellationTierDto)
  cancellationTiers: CancellationTierDto[];

  @ApiProperty({ type: [String], example: ['No smoking'] })
  @IsArray()
  @IsString({ each: true })
  houseRules: string[];
}
