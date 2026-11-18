
import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  ArrayNotEmpty,
  ArrayUnique,
  IsMongoId,
} from 'class-validator';

export class ReorderItineraryDaysDto {
  @ApiProperty({
    description: 'Day IDs in the desired order',
    type: [String],
    example: [
      '507f1f77bcf86cd799439011',
      '507f191e810c19729de860ea',
    ],
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsMongoId({ each: true })
  dayIds: string[];
}
