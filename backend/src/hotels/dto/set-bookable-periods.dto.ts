import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, ValidateNested } from 'class-validator';
import { BookablePeriodDto } from './bookable-period.dto';

export class SetBookablePeriodsDto {
  @ApiProperty({ type: [BookablePeriodDto] })
  @IsArray()
  @ArrayUnique(
    (period: BookablePeriodDto) => `${period.startDate}:${period.endDate}`,
  )
  @ValidateNested({ each: true })
  @Type(() => BookablePeriodDto)
  periods: BookablePeriodDto[];
}
