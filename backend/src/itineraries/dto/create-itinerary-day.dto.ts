
import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
} from 'class-validator';

export class CreateItineraryDayDto {
  @ApiProperty({
    example: 'Rome',
    description: 'City to visit on this day',
  })
  @IsString()
  @IsNotEmpty()
  city: string;
}
