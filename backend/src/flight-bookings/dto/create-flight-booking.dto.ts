import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { FlightPassengerType } from '../schemas/flight-booking.schema';

export const CABIN_CATEGORIES = ['economy', 'premium_economy', 'business', 'first'] as const;

export class FlightSegmentDto {
  @ApiProperty({ description: 'MongoDB ObjectId of a scheduled flight' })
  @IsMongoId() flightId: string;

  @ApiProperty({ enum: CABIN_CATEGORIES })
  @IsIn(CABIN_CATEGORIES) cabinCategory: (typeof CABIN_CATEGORIES)[number];
}

export class PassengerDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(100) firstName: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(100) lastName: string;
  @ApiProperty({ example: 'EG' }) @IsString() @MinLength(2) @MaxLength(3) nationality: string;
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(30) passportNumber: string;
  @ApiProperty({ type: String, format: 'date' }) @IsDateString() dateOfBirth: string;
  @ApiProperty({ enum: FlightPassengerType }) @IsEnum(FlightPassengerType) passengerType: FlightPassengerType;
  @ApiProperty({ required: false, default: 0, minimum: 0 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) extraBags = 0;
  @ApiProperty({ type: [Number], required: false, description: 'Weight in kg for each extra bag; required when extraBags is greater than zero' })
  @IsOptional() @ValidateIf((passenger: PassengerDto) => passenger.extraBags > 0)
  @IsArray() @Type(() => Number) @IsNumber({}, { each: true }) @Min(0.1, { each: true })
  extraBaggageWeightsKg: number[] = [];
}

export class CreateFlightBookingDto {
  @ApiProperty({ type: [FlightSegmentDto], minItems: 1, maxItems: 2, description: 'One segment for one-way, two in outbound/return order for round trip' })
  @ValidateNested({ each: true }) @Type(() => FlightSegmentDto) @ArrayMinSize(1) @ArrayMaxSize(2) segments: FlightSegmentDto[];

  @ApiProperty({ type: [PassengerDto], minItems: 1 })
  @ValidateNested({ each: true }) @Type(() => PassengerDto) @ArrayMinSize(1) passengers: PassengerDto[];
}
