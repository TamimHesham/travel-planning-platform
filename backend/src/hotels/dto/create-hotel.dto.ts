import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { HotelPolicyDto } from './hotel-policy.dto';

export class CreateHotelDto {
  @ApiProperty({ example: 'Cairo Garden Hotel' })
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'A comfortable hotel near the city center.' })
  @IsString()
  @MaxLength(2000)
  description: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['/api/hotels/media/09e32e16-d1ec-4752-a17c-78ea65777514.jpg'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  photos?: string[];

  @ApiProperty({ example: '12 Nile Street' })
  @IsString()
  @MaxLength(250)
  address: string;

  @ApiProperty({ example: 'Cairo' })
  @IsString()
  @MaxLength(100)
  city: string;

  @ApiProperty({ example: 'Egypt' })
  @IsString()
  @MaxLength(100)
  country: string;

  @ApiProperty({ example: 4, minimum: 1, maximum: 5 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(5)
  starRating: number;

  @ApiPropertyOptional({ type: [String], example: ['Wi-Fi', 'Pool'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  amenities?: string[];

  @ApiProperty({ type: HotelPolicyDto })
  @ValidateNested()
  @Type(() => HotelPolicyDto)
  policy: HotelPolicyDto;

  @ApiPropertyOptional({ description: 'Optional existing moderator; a moderator can be created after the hotel' })
  @IsOptional()
  @IsMongoId()
  moderatorId?: string;
}
