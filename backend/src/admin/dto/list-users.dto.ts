import { Transform } from 'class-transformer';
import { Equals, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ListAccountsDto } from './list-accounts.dto';

// Keep the existing query key for clients that explicitly send limit=10.
export class ListUsersDto extends ListAccountsDto {
  @ApiPropertyOptional({
    enum: [10],
    default: 10,
    description: 'Fixed page size (GEN-05); other values are rejected',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === '10' ? 10 : value))
  @Equals(10)
  limit: number = 10;
}
