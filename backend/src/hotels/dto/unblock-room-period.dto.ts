import { ApiProperty } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';

export class UnblockRoomPeriodDto {
  @ApiProperty({ example: '2026-12-24', description: 'Inclusive date' })
  @IsDateString()
  startDate: string;

  @ApiProperty({ example: '2026-12-27', description: 'Exclusive date' })
  @IsDateString()
  endDate: string;
}
