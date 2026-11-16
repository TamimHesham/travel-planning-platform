import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsEnum,
  IsIn,
  IsInt,
  IsMongoId,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

// GEN-10 transport labels only; no content/report persistence schema.
export enum ModeratedContentType {
  POST = 'post',
  COMMENT = 'comment',
  REVIEW = 'review',
  ITINERARY = 'itinerary',
}
export enum ModerationDecision {
  DISMISS = 'dismiss',
  HIDE = 'hide',
  DELETE = 'delete',
}
export enum ModerationReportStatus {
  OPEN = 'open',
  RESOLVED = 'resolved',
}
// AVAILABLE means not administratively hidden/deleted, NOT necessarily public.
export enum ModerationContentState {
  AVAILABLE = 'available',
  HIDDEN = 'hidden',
  DELETED = 'deleted',
}

export class ListOpenReportsDto {
  @ApiPropertyOptional({ enum: ModeratedContentType })
  @IsOptional()
  @IsEnum(ModeratedContentType)
  contentType?: ModeratedContentType;

  @ApiPropertyOptional({
    enum: [ModerationReportStatus.OPEN],
    default: 'open',
    description: 'GEN-10 lists open reports only',
  })
  @IsOptional()
  @Equals(ModerationReportStatus.OPEN)
  status: ModerationReportStatus.OPEN = ModerationReportStatus.OPEN;

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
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

export class ReportPathDto {
  @ApiProperty({ description: 'Report ID from route path' })
  @IsMongoId()
  reportId: string;
}

export class ReportDecisionDto {
  @ApiProperty({ enum: ModerationDecision })
  @IsEnum(ModerationDecision)
  decision: ModerationDecision;
}

export class ContentPathDto {
  @ApiProperty({ enum: ModeratedContentType })
  @IsEnum(ModeratedContentType)
  contentType: ModeratedContentType;
  @ApiProperty() @IsMongoId() contentId: string;
}

export class ContentDecisionDto {
  @ApiProperty({ enum: [ModerationDecision.HIDE, ModerationDecision.DELETE] })
  @IsIn([ModerationDecision.HIDE, ModerationDecision.DELETE])
  decision: ModerationDecision.HIDE | ModerationDecision.DELETE;
}

// Combined internal policy inputs retain strict validation.
export class ResolveReportDto extends ReportDecisionDto {
  @ApiProperty() @IsMongoId() reportId: string;
}
export class DirectContentModerationDto extends ContentDecisionDto {
  @ApiProperty({ enum: ModeratedContentType })
  @IsEnum(ModeratedContentType)
  contentType: ModeratedContentType;
  @ApiProperty() @IsMongoId() contentId: string;
}

export class OpenReportResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ModeratedContentType })
  contentType: ModeratedContentType;
  @ApiProperty() contentId: string;
  @ApiProperty({
    description: 'Reason text only, not an HTML rendering instruction',
  })
  reason: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Reporter ID only; null when the populated account no longer exists; no profile data',
  })
  reporterId: string | null;
  @ApiProperty({ enum: [ModerationReportStatus.OPEN] })
  status: ModerationReportStatus.OPEN;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

export class OpenReportPageDto {
  @ApiProperty({ type: [OpenReportResponseDto] })
  items: OpenReportResponseDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty({ enum: [10] }) pageSize: number;
  @ApiProperty() totalPages: number;
}

// Future success response only; blocked workflows never return it.
export class ModerationResultDto {
  @ApiProperty({ enum: ModerationDecision }) decision: ModerationDecision;
  @ApiProperty({ type: String, nullable: true }) reportId: string | null;
  @ApiProperty({ enum: ModeratedContentType })
  contentType: ModeratedContentType;
  @ApiProperty() contentId: string;
}
