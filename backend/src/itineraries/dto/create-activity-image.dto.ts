
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';

import {
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';

export class CreateActivityImageDto {
  @ApiProperty({
    example: 'https://example.com/colosseum.jpg',
    description: 'HTTPS URL of the activity image',
  })
  @IsString()
  @IsNotEmpty()
  @IsUrl({
    protocols: ['https'],
    require_protocol: true,
  })
  url: string;

  @ApiPropertyOptional({
    example: 'The Colosseum in Rome',
  })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  caption?: string;
}
