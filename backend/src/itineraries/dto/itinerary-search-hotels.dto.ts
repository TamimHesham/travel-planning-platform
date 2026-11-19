
import { PartialType } from '@nestjs/swagger';
import { SearchHotelsDto } from '../../hotels/dto/search-hotels.dto';

export class ItinerarySearchHotelsDto extends PartialType(
  SearchHotelsDto,
) {}
