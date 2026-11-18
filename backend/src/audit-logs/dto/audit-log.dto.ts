import { Transform, Type } from 'class-transformer';
import {
  Equals,
  IsIP,
  IsEnum,
  IsInt,
  IsISO8601,
  IsMongoId,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// GEN-07: Events are supplied only by authorized backend admin operations.
export enum AuditAction {
  CREATE = 'create',
  // ACC-07a: Identifies the operation only; never contains password data.
  RESET_PASSWORD = 'reset_password',
  SUSPEND = 'suspend',
  REACTIVATE = 'reactivate',
  DEACTIVATE = 'deactivate',
  DELETE = 'delete',
  HIDE = 'hide',
  DISMISS = 'dismiss',
}

export enum AuditTargetType {
  USER = 'user',
  MODERATOR = 'moderator',
  HOTEL = 'hotel',
  AIRLINE = 'airline',
  POST = 'post',
  COMMENT = 'comment',
  REVIEW = 'review',
  ITINERARY = 'itinerary',
  REPORT = 'report',
}

export class AuditMetadataDto {
  @ApiPropertyOptional({
    description: 'Validated provider ID only; no arbitrary metadata',
  })
  @IsOptional()
  @IsMongoId()
  assignedProviderId?: string;
}

export class RecordAuditLogDto {
  @ApiProperty({
    description:
      'Authenticated administrator ID supplied by the backend, never a request body',
  })
  @IsMongoId()
  actorId: string;

  @ApiProperty({ enum: AuditAction })
  @IsEnum(AuditAction)
  action: AuditAction;

  @ApiProperty({ enum: AuditTargetType })
  @IsEnum(AuditTargetType)
  targetType: AuditTargetType;

  @ApiProperty({
    description: 'ID of the affected account, provider, content or report',
  })
  @IsMongoId()
  targetId: string;

  @ApiPropertyOptional({ type: AuditMetadataDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AuditMetadataDto)
  details?: AuditMetadataDto;

  @ApiPropertyOptional({
    description: 'Validated source IP supplied by the backend',
  })
  @IsOptional()
  @IsIP()
  ipAddress?: string;
}

export class ListAuditLogsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  actorId?: string;

  @ApiPropertyOptional({ enum: AuditAction })
  @IsOptional()
  @IsEnum(AuditAction)
  action?: AuditAction;

  @ApiPropertyOptional({ enum: AuditTargetType })
  @IsOptional()
  @IsEnum(AuditTargetType)
  targetType?: AuditTargetType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  targetId?: string;

  @ApiPropertyOptional({
    description: 'Inclusive ISO 8601 timestamp with timezone',
    format: 'date-time',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    description: 'Inclusive ISO 8601 timestamp with timezone',
    format: 'date-time',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    maximum: Math.floor(Number.MAX_SAFE_INTEGER / 10),
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(Math.floor(Number.MAX_SAFE_INTEGER / 10))
  page: number = 1;

  @ApiPropertyOptional({
    enum: [10],
    default: 10,
    description: 'Fixed page size (GEN-05)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === '10' ? 10 : value))
  @Equals(10)
  limit?: number;
}

// Canonical read projection: null indicates malformed/unsupported historical
// fields, never a fabricated identity or an arbitrary stored credential string.
export class AuditLogResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ type: String, nullable: true }) actorId: string | null;
  @ApiProperty({ enum: AuditAction, nullable: true })
  action: AuditAction | null;
  @ApiProperty({ enum: AuditTargetType, nullable: true })
  targetType: AuditTargetType | null;
  @ApiProperty({ type: String, nullable: true }) targetId: string | null;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Server timestamp; null only for malformed historical values',
  })
  createdAt: Date | null;
  @ApiPropertyOptional({
    enum: [
      'USER_SUSPENDED',
      'USER_REACTIVATED',
      'USER_PASSWORD_RESET',
      'MODERATOR_CREATED',
    ],
  })
  legacyAction?: string;
  @ApiPropertyOptional({ type: AuditMetadataDto }) details?: AuditMetadataDto;
  @ApiPropertyOptional() ipAddress?: string;
}

export class AuditLogPageDto {
  @ApiProperty({ type: [AuditLogResponseDto] }) items: AuditLogResponseDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty({ enum: [10] }) pageSize: number;
  @ApiProperty() totalPages: number;
}

export class AdministrativeAuditLogItemDto {
  @ApiProperty() _id: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Known legacy action name when present; otherwise canonicalAction',
  })
  action: string | null;
  @ApiProperty({ enum: AuditAction, nullable: true })
  canonicalAction: AuditAction | null;
  @ApiProperty({ type: String, nullable: true }) performedBy: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) targetUserId?:
    string | null;
  @ApiProperty({ type: String, nullable: true }) actorId: string | null;
  @ApiProperty({ enum: AuditTargetType, nullable: true })
  targetType: AuditTargetType | null;
  @ApiProperty({ type: String, nullable: true }) targetId: string | null;
  @ApiPropertyOptional({ type: AuditMetadataDto }) details?: AuditMetadataDto;
  @ApiPropertyOptional() ipAddress?: string;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Server timestamp; null only for malformed historical values',
  })
  createdAt: Date | null;
}

export class AuditLogPaginationDto {
  @ApiProperty() page: number;
  @ApiProperty({ enum: [10] }) limit: number;
  @ApiProperty() total: number;
  @ApiProperty() totalPages: number;
}

export class AdministrativeAuditLogPageDto {
  @ApiProperty({ type: [AdministrativeAuditLogItemDto] })
  data: AdministrativeAuditLogItemDto[];
  @ApiProperty({ type: AuditLogPaginationDto })
  pagination: AuditLogPaginationDto;
}
