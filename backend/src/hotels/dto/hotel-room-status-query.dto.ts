import { ApiProperty } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';

export class HotelRoomStatusQueryDto {
  @ApiProperty({ example: '2026-12-01', format: 'date' })
  @IsDateString()
  checkIn: string;

  @ApiProperty({ example: '2026-12-05', format: 'date' })
  @IsDateString()
  checkOut: string;
}
