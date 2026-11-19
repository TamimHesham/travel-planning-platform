
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  MaxLength,
  IsNotEmpty,
} from 'class-validator';

export class CreateItineraryDayDto {
  @ApiProperty({
    example: 'cairo',
    description: 'City to visit on this day',
  })
  @IsString()
  @IsNotEmpty()
  city: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
