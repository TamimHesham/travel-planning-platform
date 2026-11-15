import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsString, MaxLength } from 'class-validator';

export class BlockRoomPeriodDto {
  @ApiProperty({ example: '2026-12-24', description: 'Inclusive date' })
  @IsDateString()
  startDate: string;

  @ApiProperty({ example: '2026-12-27', description: 'Exclusive date' })
  @IsDateString()
  endDate: string;

  @ApiProperty({ example: 'Annual maintenance' })
  @IsString()
  @MaxLength(500)
  reason: string;
}
