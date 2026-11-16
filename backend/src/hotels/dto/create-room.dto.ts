import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Min,
} from 'class-validator';
import { RoomType } from '../schemas/room.schema';

export class CreateRoomDto {
  @ApiProperty({
    example: '204',
    description: 'Unique room number or name within this hotel',
  })
  @IsString()
  @MaxLength(100)
  roomNumber: string;

  @ApiProperty({ enum: RoomType, example: RoomType.DOUBLE })
  @IsEnum(RoomType)
  roomType: RoomType;

  @ApiProperty({ example: 'A spacious room with a king-size bed.' })
  @IsString()
  @MaxLength(2000)
  description: string;

  @ApiProperty({ example: 2, minimum: 1, description: 'Number of beds' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  bedCount: number;

  @ApiProperty({ example: 2, minimum: 1, description: 'Maximum occupancy' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  capacity: number;

  @ApiProperty({ example: 120, minimum: 0.01 })
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  pricePerNight: number;

  @ApiProperty({ example: 'USD', minLength: 3, maxLength: 3 })
  @IsString()
  @Length(3, 3)
  currency: string;

  @ApiPropertyOptional({ type: [String], example: ['Balcony', 'Sea view'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  amenities?: string[];
}
