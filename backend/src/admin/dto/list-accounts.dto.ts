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
      'Case-insensitive literal substring of full name or email; surrounding whitespace is ignored',
    maxLength: 200,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(200)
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

export class AccountListingItemDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ description: 'First and last name joined with a space' })
  name: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ enum: UserRole })
  role: UserRole;

  @ApiProperty({ enum: UserStatus })
  status: UserStatus;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'User createdAt timestamp; null only for legacy records missing that timestamp',
  })
  registrationDate: Date | null;
}

// ACC-14: Models for the future guarded GET /api/admin/accounts response.
export class AccountListingPageDto {
  @ApiProperty({ type: [AccountListingItemDto] })
  items: AccountListingItemDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty({ enum: [10] })
  pageSize: number;

  @ApiProperty()
  totalPages: number;
}
