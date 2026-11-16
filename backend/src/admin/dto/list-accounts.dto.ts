import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole, UserStatus } from '../../users/schemas/user.schema';

// ACC-14: Reuse Member 1's role/status definitions without changing them.
export class ListAccountsDto {
  @ApiPropertyOptional({
    description:
      'Case-insensitive literal substring of first name, last name or email; surrounding whitespace is ignored',
    maxLength: 100,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    maximum: Math.floor(Number.MAX_SAFE_INTEGER / 10),
    description: 'Page number; page size is fixed at 10 (GEN-05)',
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

// Existing HTTP fields are retained for compatibility with /api/admin/users.
export class AccountListingItemDto {
  @ApiProperty() id: string;
  @ApiProperty({
    description:
      'Given name; together with lastName represents the account name',
  })
  firstName: string;
  @ApiProperty() lastName: string;
  @ApiProperty() email: string;
  @ApiProperty({ enum: UserRole }) role: UserRole;
  @ApiProperty({ enum: UserStatus }) status: UserStatus;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Existing moderator assignment; null if unassigned',
  })
  assignedProviderId: string | null;
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description:
      'Registration date; omitted for legacy accounts without a timestamp',
  })
  createdAt?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) updatedAt?: Date;
}

export class AccountListingPaginationDto {
  @ApiProperty() page: number;
  @ApiProperty({ enum: [10] }) limit: number;
  @ApiProperty() total: number;
  @ApiProperty() totalPages: number;
}

export class AccountListingPageDto {
  @ApiProperty({ type: [AccountListingItemDto] }) data: AccountListingItemDto[];
  @ApiProperty({ type: AccountListingPaginationDto })
  pagination: AccountListingPaginationDto;
}
