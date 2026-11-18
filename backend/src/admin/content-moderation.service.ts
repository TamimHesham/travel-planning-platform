import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { isISO8601, isMongoId, validateSync } from 'class-validator';
import { UsersService } from '../users/users.service';
import { UserRole, UserStatus } from '../users/schemas/user.schema';
import {
  AuditAction,
  AuditTargetType,
  RecordAuditLogDto,
} from '../audit-logs/dto/audit-log.dto';
import { MODERATION_READER } from './content-moderation.reader';
import type {
  ModerationReader,
  ModerationReportSnapshot,
  ModerationContentSnapshot,
} from './content-moderation.reader';
import {
  DirectContentModerationDto,
  ListOpenReportsDto,
  ModeratedContentType,
  ModerationContentState,
  ModerationDecision,
  ModerationReportStatus,
  OpenReportPageDto,
  ResolveReportDto,
} from './dto/content-moderation.dto';

function validated<T extends object>(type: new () => T, input: unknown): T {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.values(input).some((value) => value === null)
  )
    throw new BadRequestException(
      'GEN-10 input must be a non-null object with non-null fields',
    );
  const dto = plainToInstance(type, input);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
    validationError: { target: false, value: false },
  });
  if (errors.length)
    throw new BadRequestException({
      message: 'Invalid moderation input',
      fields: errors.map((error) => error.property),
    });
  return dto;
}
function malformed(): never {
  throw new BadGatewayException('Invalid moderation owner projection');
}
function report(value: ModerationReportSnapshot): ModerationReportSnapshot {
  if (
    !value ||
    !isMongoId(value.id) ||
    !isMongoId(value.contentId) ||
    (value.reporterId !== null && !isMongoId(value.reporterId)) ||
    !Object.values(ModeratedContentType).includes(value.contentType) ||
    !Object.values(ModerationReportStatus).includes(value.status) ||
    typeof value.reason !== 'string' ||
    !value.reason.trim() ||
    value.reason.length > 500 ||
    typeof value.createdAt !== 'string' ||
    !isISO8601(value.createdAt, { strict: true }) ||
    !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value.createdAt) ||
    !Number.isFinite(Date.parse(value.createdAt))
  )
    return malformed();
  // Allowlist prevents owner fields and nested private objects escaping.
  return {
    id: value.id.toLowerCase(),
    contentType: value.contentType,
    contentId: value.contentId.toLowerCase(),
    reason: value.reason,
    reporterId: value.reporterId?.toLowerCase() ?? null,
    status: value.status,
    createdAt: value.createdAt,
  };
}
const AUDIT_TYPE: Record<ModeratedContentType, AuditTargetType> = {
  post: AuditTargetType.POST,
  comment: AuditTargetType.COMMENT,
  review: AuditTargetType.REVIEW,
  itinerary: AuditTargetType.ITINERARY,
};
export interface ModerationPlan {
  reportId: string | null;
  contentType: ModeratedContentType;
  contentId: string;
  decision: ModerationDecision;
  resolveReport: boolean;
  contentChange: 'none' | 'hide' | 'delete';
  visibilityRestriction: 'unchanged' | 'author_and_admins_only' | 'no_access';
  audit: RecordAuditLogDto;
}

@Injectable()
export class ContentModerationService {
  constructor(
    private readonly users: UsersService,
    @Inject(MODERATION_READER) private readonly reader: ModerationReader,
  ) {}

  private async ownerRead<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await read();
    } catch (error: unknown) {
      // Do not forward source errors that may contain private content/credentials.
      if (error instanceof ServiceUnavailableException)
        throw new ServiceUnavailableException(
          'GEN-10 owner read dependency is blocked or unavailable',
        );
      throw new BadGatewayException('Moderation owner read failed');
    }
  }
  private async requireAdministrator(actorId: unknown): Promise<string> {
    if (typeof actorId !== 'string' || !isMongoId(actorId))
      throw new ForbiddenException(
        'An authenticated active administrator is required',
      );
    const actor = await this.ownerRead(() => this.users.findById(actorId));
    if (
      !actor ||
      actor.role !== UserRole.ADMIN ||
      actor.status !== UserStatus.ACTIVE
    )
      throw new ForbiddenException(
        'An authenticated active administrator is required',
      );
    return actorId.toLowerCase();
  }

  // actorId must come from Member 1's authenticated principal. These account
  // checks do not authenticate the identity or replace the canonical HTTP guards.
  async listReports(
    actorId: unknown,
    input: unknown = {},
  ): Promise<OpenReportPageDto> {
    const dto = validated(ListOpenReportsDto, input);
    await this.requireAdministrator(actorId);
    const page = dto.page ?? 1;
    const result = await this.ownerRead(() =>
      this.reader.listOpenReports({
        status: ModerationReportStatus.OPEN,
        ...(dto.contentType ? { contentType: dto.contentType } : {}),
        offset: (page - 1) * 10,
        limit: 10,
        sort: [['createdAt', 'desc']],
      }),
    );
    if (
      !result ||
      !Array.isArray(result.items) ||
      result.items.length > 10 ||
      !Number.isSafeInteger(result.total) ||
      result.total < result.items.length
    )
      return malformed();
    const items = result.items.map((value) => {
      const item = report(value);
      if (
        item.status !== ModerationReportStatus.OPEN ||
        (dto.contentType && item.contentType !== dto.contentType)
      )
        return malformed();
      return { ...item, status: ModerationReportStatus.OPEN as const };
    });
    return {
      items,
      total: result.total,
      page,
      pageSize: 10,
      totalPages: Math.ceil(result.total / 10),
    };
  }

  private async content(
    type: ModeratedContentType,
    id: string,
  ): Promise<ModerationContentSnapshot> {
    const canonicalId = id.toLowerCase();
    const value = await this.ownerRead(() =>
      this.reader.findContent(type, canonicalId),
    );
    if (!value) throw new NotFoundException('Content not found');
    if (
      !isMongoId(value.id) ||
      value.id.toLowerCase() !== canonicalId ||
      value.type !== type ||
      !isMongoId(value.authorId) ||
      !Object.values(ModerationContentState).includes(value.state)
    )
      return malformed();
    return {
      id: canonicalId,
      type,
      authorId: value.authorId.toLowerCase(),
      state: value.state,
    };
  }
  private contentPlan(
    actorId: string,
    value: ModerationContentSnapshot,
    decision: ModerationDecision.HIDE | ModerationDecision.DELETE,
    reportId: string | null,
  ): ModerationPlan {
    if (
      value.state === ModerationContentState.DELETED ||
      (decision === ModerationDecision.HIDE &&
        value.state === ModerationContentState.HIDDEN)
    )
      throw new ConflictException(
        'Content is already hidden or deleted for this operation',
      );
    return {
      reportId,
      contentType: value.type,
      contentId: value.id,
      decision,
      resolveReport: reportId !== null,
      contentChange: decision,
      visibilityRestriction:
        decision === ModerationDecision.HIDE
          ? 'author_and_admins_only'
          : 'no_access',
      audit: {
        actorId,
        targetId: value.id,
        targetType: AUDIT_TYPE[value.type],
        action:
          decision === ModerationDecision.HIDE
            ? AuditAction.HIDE
            : AuditAction.DELETE,
      },
    };
  }

  async prepareReportResolution(
    actorId: unknown,
    input: unknown,
  ): Promise<ModerationPlan> {
    const dto = validated(ResolveReportDto, input);
    const adminId = await this.requireAdministrator(actorId);
    const raw = await this.ownerRead(() =>
      this.reader.findReport(dto.reportId.toLowerCase()),
    );
    if (!raw) throw new NotFoundException('Report not found');
    const current = report(raw);
    if (current.id !== dto.reportId.toLowerCase()) return malformed();
    if (current.status !== ModerationReportStatus.OPEN)
      throw new ConflictException('Report is already resolved');
    if (dto.decision === ModerationDecision.DISMISS) {
      // Dismissal does not require existing content and never unhides it.
      return {
        reportId: current.id,
        contentType: current.contentType,
        contentId: current.contentId,
        decision: dto.decision,
        resolveReport: true,
        contentChange: 'none',
        visibilityRestriction: 'unchanged',
        audit: {
          actorId: adminId,
          action: AuditAction.DISMISS,
          targetType: AuditTargetType.REPORT,
          targetId: current.id,
        },
      };
    }
    return this.contentPlan(
      adminId,
      await this.content(current.contentType, current.contentId),
      dto.decision,
      current.id,
    );
  }

  async prepareDirectAction(
    actorId: unknown,
    input: unknown,
  ): Promise<ModerationPlan> {
    const dto = validated(DirectContentModerationDto, input);
    const adminId = await this.requireAdministrator(actorId);
    return this.contentPlan(
      adminId,
      await this.content(dto.contentType, dto.contentId),
      dto.decision,
      null,
    );
  }
  async resolveReport(actorId: unknown, input: unknown): Promise<never> {
    await this.prepareReportResolution(actorId, input);
    return this.persistenceBlocked();
  }
  async moderateContent(actorId: unknown, input: unknown): Promise<never> {
    await this.prepareDirectAction(actorId, input);
    return this.persistenceBlocked();
  }
  private persistenceBlocked(): never {
    throw new ServiceUnavailableException(
      'GEN-10 report/content persistence, owner visibility enforcement and coordinated audit recording are blocked pending owner interfaces',
    );
  }
}
