import {
  IsOptional,
  IsString,
  IsEnum,
  IsInt,
  Min,
  Max,
  MaxLength,
} from 'class-validator';

import { Type } from 'class-transformer';

import {
  UserRole,
  UserStatus,
} from '../../users/schemas/user.schema';

export class ListUsersDto {
  // Pagination
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;

  // Search by name or email
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  // Filter by role
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  // Filter by account status
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}