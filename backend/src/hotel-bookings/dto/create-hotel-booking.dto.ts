import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsInt,
  IsMongoId,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class HotelRoomAllocationDto {
  @ApiProperty({ description: 'MongoDB ObjectId of an individually bookable room' })
  @IsMongoId() roomId: string;

  @ApiProperty({ minimum: 0 })
  @Type(() => Number) @IsInt() @Min(0) adults: number;

  @ApiProperty({ type: [Number], description: 'Each child age in years, from 0 through 17' })
  @IsArray() @Type(() => Number) @IsInt({ each: true }) @Min(0, { each: true }) @Max(17, { each: true }) childAges: number[] = [];
}

export class CreateHotelBookingDto {
  @ApiProperty({ description: 'MongoDB ObjectId of the hotel' })
  @IsMongoId() hotelId: string;

  @ApiProperty({ type: String, format: 'date' })
  @IsDateString() checkIn: string;

  @ApiProperty({ type: String, format: 'date' })
  @IsDateString() checkOut: string;

  @ApiProperty({ type: [HotelRoomAllocationDto], minItems: 1, description: 'All room allocations in this reservation; rooms must belong to the same hotel' })
  @ValidateNested({ each: true }) @Type(() => HotelRoomAllocationDto) @ArrayMinSize(1) @ArrayUnique((allocation: HotelRoomAllocationDto) => allocation.roomId) roomAllocations: HotelRoomAllocationDto[];
}
