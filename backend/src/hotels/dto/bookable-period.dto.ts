import { ApiProperty } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';

export class BookablePeriodDto {
  @ApiProperty({ example: '2026-12-01', description: 'Inclusive date' })
  @IsDateString()
  startDate: string;

  @ApiProperty({ example: '2026-12-31', description: 'Exclusive date' })
  @IsDateString()
  endDate: string;
}
