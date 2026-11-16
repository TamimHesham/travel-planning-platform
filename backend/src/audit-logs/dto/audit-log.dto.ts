import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsMongoId,
  IsOptional,
  Max,
  Min,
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

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Math.floor(Number.MAX_SAFE_INTEGER / 10))
  page: number = 1;
}

// Swagger models for the future guarded GET /api/admin/audit-logs endpoint.
export class AuditLogResponseDto extends RecordAuditLogDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class AuditLogPageDto {
  @ApiProperty({ type: [AuditLogResponseDto] })
  items: AuditLogResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty({ enum: [10] })
  pageSize: number;

  @ApiProperty()
  totalPages: number;
}
