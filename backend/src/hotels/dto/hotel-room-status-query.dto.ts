import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, Min } from 'class-validator';

export class HotelRoomStatusQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiProperty({ example: '2026-12-01', format: 'date' })
  @IsDateString()
  checkIn: string;

  @ApiProperty({ example: '2026-12-05', format: 'date' })
  @IsDateString()
  checkOut: string;
}
