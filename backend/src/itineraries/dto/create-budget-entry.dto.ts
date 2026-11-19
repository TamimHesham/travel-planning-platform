
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsMongoId,
  IsNumber,
  IsString,
  IsNotEmpty,
  IsOptional,
  Min,
  MaxLength,
  Matches,
} from 'class-validator';

import { BudgetCategory } from '../schemas/itinerary.schema';

export class CreateBudgetEntryDto {
  @ApiProperty()
  @IsMongoId()
  dayId: string;

  @ApiProperty({
    enum: BudgetCategory,
    example: BudgetCategory.FOOD,
  })
  @IsEnum(BudgetCategory)
  category: BudgetCategory;

  @ApiPropertyOptional({
    example: 'Dinner in Rome',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @ApiProperty({
    example: 45,
    minimum: 0,
  })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiProperty({
    example: 'EUR',
    description: 'Three-letter currency code',
  })
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency: string;
}
