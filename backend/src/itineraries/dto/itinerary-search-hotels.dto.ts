
import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsMongoId, IsOptional } from 'class-validator';
import { SearchHotelsDto } from '../../hotels/dto/search-hotels.dto';

export class ItinerarySearchHotelsDto extends PartialType(
  OmitType(SearchHotelsDto, ['city', 'country', 'checkIn', 'checkOut'] as const),
) {
  @ApiPropertyOptional({ description: 'First day ID of the selected city group' })
  @IsOptional()
  @IsMongoId()
  firstDayId?: string;
}
