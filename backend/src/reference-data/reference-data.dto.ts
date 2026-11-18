import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
export class ReferencePageQueryDto {
  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    maximum: Math.floor(Number.MAX_SAFE_INTEGER / 10),
    description: 'Fixed page size 10 (GEN-05)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(Math.floor(Number.MAX_SAFE_INTEGER / 10))
  page: number = 1;
}
export class CitiesQueryDto extends ReferencePageQueryDto {
  @ApiPropertyOptional({
    description: 'Country identifier; normalized to uppercase',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z]{2}$/)
  countryCode?: string;
}
export class AttractionsQueryDto extends ReferencePageQueryDto {
  @ApiPropertyOptional({ description: 'Exact official city identifier' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  @Matches(/\S/)
  cityId?: string;
}
export class CountryReferenceDto {
  @ApiProperty() code: string;
  @ApiProperty() name: string;
  @ApiProperty() currency: string;
}
export class CityReferenceDto {
  @ApiProperty() city_id: string;
  @ApiProperty() name: string;
  @ApiProperty() country_code: string;
}
export class AttractionReferenceDto {
  @ApiProperty() attraction_id: string;
  @ApiProperty() name: string;
  @ApiProperty() city_id: string;
}
export class ReferencePageDto {
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty({ enum: [10] }) pageSize: number;
  @ApiProperty() totalPages: number;
}
export class CountriesPageDto extends ReferencePageDto {
  @ApiProperty({ type: [CountryReferenceDto] }) items: CountryReferenceDto[];
}
export class CitiesPageDto extends ReferencePageDto {
  @ApiProperty({ type: [CityReferenceDto] }) items: CityReferenceDto[];
}
export class AttractionsPageDto extends ReferencePageDto {
  @ApiProperty({ type: [AttractionReferenceDto] })
  items: AttractionReferenceDto[];
}
export class CurrenciesPageDto extends ReferencePageDto {
  @ApiProperty({
    type: [String],
    description:
      'Distinct currency codes derived from persisted country records',
  })
  items: string[];
}
