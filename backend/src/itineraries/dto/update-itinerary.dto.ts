
import { PartialType, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

import { CreateItineraryDto } from './create-itinerary.dto';

export class UpdateItineraryDto extends PartialType(
  CreateItineraryDto,
) {
  @ApiPropertyOptional({
    example: true,
    description: 'Whether the itinerary is publicly accessible',
  })
  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;
}
