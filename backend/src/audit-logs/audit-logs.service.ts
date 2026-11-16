import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { plainToInstance } from 'class-transformer';
import { isISO8601, validateSync } from 'class-validator';
import { isIP } from 'node:net';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { AuditLog } from './schemas/audit-log.schema';
import {
  AuditAction,
  AuditTargetType,
  AuditLogResponseDto,
  ListAuditLogsDto,
  RecordAuditLogDto,
} from './dto/audit-log.dto';

export interface CreateAuditLogDto {
  action: string;
  performedBy: string;
  targetUserId?: string;
  targetType?: AuditTargetType;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

const legacyActions = new Map<string, AuditAction>([
  ['USER_SUSPENDED', AuditAction.SUSPEND],
  ['USER_REACTIVATED', AuditAction.REACTIVATE],
  ['USER_PASSWORD_RESET', AuditAction.RESET_PASSWORD],
  ['MODERATOR_CREATED', AuditAction.CREATE],
]);
const legacyUserActions = [
  'USER_SUSPENDED',
  'USER_REACTIVATED',
  'USER_PASSWORD_RESET',
];
const projection = {
  _id: 1,
  actorId: 1,
  action: 1,
  targetType: 1,
  targetId: 1,
  createdAt: 1,
  legacyAction: 1,
  performedBy: 1,
  targetUserId: 1,
  'details.assignedProviderId': 1,
  ipAddress: 1,
} as const;

function validated<T extends object>(type: new () => T, input: unknown): T {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.values(input).some((value) => value === null)
  ) {
    throw new BadRequestException(
      'Audit input must be an object with non-null fields',
    );
  }
  const dto = plainToInstance(type, input);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
    validationError: { target: false, value: false },
  });
  if (errors.length)
    throw new BadRequestException({
      message: 'Invalid audit input',
      fields: errors.map((error) => error.property),
    });
  return dto;
}

function safeId(value: unknown): string | undefined {
  const text = value instanceof Types.ObjectId ? value.toHexString() : value;
  return typeof text === 'string' && /^[a-fA-F0-9]{24}$/.test(text)
    ? text.toLowerCase()
    : undefined;
}

// Apply the same allowlist on write AND read: historical arbitrary metadata must
// not leak through the compatibility API. No free-text metadata is supported.
function safeMetadata(details: unknown, ipAddress: unknown) {
  const assignedProviderId =
    details && typeof details === 'object' && !Array.isArray(details)
      ? safeId((details as Record<string, unknown>).assignedProviderId)
      : undefined;
  return {
    ...(assignedProviderId ? { details: { assignedProviderId } } : {}),
    ...(typeof ipAddress === 'string' && isIP(ipAddress) ? { ipAddress } : {}),
  };
}

function response(
  log: AuditLog & { _id: Types.ObjectId },
): AuditLogResponseDto {
  const action =
    legacyActions.get(log.action) ??
    (Object.values(AuditAction).includes(log.action) ? log.action : undefined);
  const legacyAction =
    legacyActions.get(log.legacyAction ?? '') === action && action
      ? log.legacyAction
      : legacyActions.has(log.action)
        ? log.action
        : undefined;
  // Do not expose arbitrary historical strings as actions, IDs or target types.
  return {
    id: log._id.toString(),
    actorId: safeId(log.actorId ?? log.performedBy) ?? null,
    action: action ?? null,
    targetType: Object.values(AuditTargetType).includes(log.targetType)
      ? log.targetType
      : log.targetType == null && action
        ? String(log.action) === 'MODERATOR_CREATED'
          ? AuditTargetType.MODERATOR
          : AuditTargetType.USER
        : null,
    targetId: safeId(log.targetId ?? log.targetUserId) ?? null,
    createdAt:
      log.createdAt instanceof Date && Number.isFinite(log.createdAt.getTime())
        ? log.createdAt
        : typeof log.createdAt === 'string' &&
            isISO8601(log.createdAt, { strict: true }) &&
            /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(log.createdAt)
          ? new Date(log.createdAt)
          : null,
    ...(legacyAction ? { legacyAction } : {}),
    ...safeMetadata(log.details, log.ipAddress),
  };
}

// Canonical fields take precedence; only records without them use legacy aliases.
function idFilter(field: string, legacy: string, id: string) {
  const value = new Types.ObjectId(id);
  return {
    $or: [
      { [field]: value },
      {
        $and: [
          { [field]: null },
          {
            $or: [
              { [legacy]: value },
              { [legacy]: { $regex: `^${id}$`, $options: 'i' } },
            ],
          },
        ],
      },
    ],
  };
}

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectModel(AuditLog.name) private readonly model: Model<AuditLog>,
  ) {}

  private async insert(
    dto: RecordAuditLogDto,
    session?: ClientSession,
    compatibility: Record<string, unknown> = {},
  ) {
    const entry = {
      actorId: new Types.ObjectId(dto.actorId),
      action: dto.action,
      targetType: dto.targetType,
      targetId: new Types.ObjectId(dto.targetId),
      ...safeMetadata(dto.details, dto.ipAddress),
      ...compatibility,
    };
    // Mongoose's array form is necessary when passing create options/session.
    if (session) {
      const [log] = await this.model.create([entry], { session });
      return log;
    }
    return this.model.create(entry);
  }

  // Internal only. Identity/authorization belongs to the guarded caller.
  async record(
    input: unknown,
    session?: ClientSession,
  ): Promise<AuditLogResponseDto> {
    return response(
      await this.insert(validated(RecordAuditLogDto, input), session),
    );
  }

  // Retain the existing transactional caller interface and stored aliases.
  async create(
    data: CreateAuditLogDto,
    session?: ClientSession,
  ): Promise<AuditLog> {
    if (!data || typeof data !== 'object')
      throw new BadRequestException('Invalid audit input');
    const action = legacyActions.get(data.action) ?? data.action;
    const dto = validated(RecordAuditLogDto, {
      actorId: data.performedBy,
      action,
      targetId: data.targetUserId,
      targetType:
        data.targetType ??
        (data.action === 'MODERATOR_CREATED'
          ? AuditTargetType.MODERATOR
          : AuditTargetType.USER),
      ...safeMetadata(data.details, data.ipAddress),
    });
    return this.insert(dto, session, {
      ...(legacyActions.has(data.action) ? { legacyAction: data.action } : {}),
      performedBy: dto.actorId.toLowerCase(),
      targetUserId: dto.targetId.toLowerCase(),
    });
  }

  async list(input: unknown = {}) {
    const dto = validated(ListAuditLogsDto, input);
    const page = dto.page ?? 1;
    const bounds: { $gte?: Date; $lte?: Date } = {};
    for (const [value, key] of [
      [dto.from, '$gte'],
      [dto.to, '$lte'],
    ] as const) {
      if (value !== undefined) {
        if (
          !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
          !Number.isFinite(Date.parse(value))
        )
          throw new BadRequestException(
            'Audit date filters require valid timestamps with timezones',
          );
        bounds[key] = new Date(value);
      }
    }
    if (bounds.$gte && bounds.$lte && bounds.$gte > bounds.$lte)
      throw new BadRequestException('from must not be after to');
    const clauses: Record<string, unknown>[] = [];
    if (dto.actorId)
      clauses.push(idFilter('actorId', 'performedBy', dto.actorId));
    if (dto.targetId)
      clauses.push(idFilter('targetId', 'targetUserId', dto.targetId));
    if (dto.action)
      clauses.push({
        action: {
          $in: [
            dto.action,
            ...Array.from(legacyActions)
              .filter(([, value]) => value === dto.action)
              .map(([key]) => key),
          ],
        },
      });
    if (dto.targetType) {
      const oldActions =
        dto.targetType === AuditTargetType.MODERATOR
          ? ['MODERATOR_CREATED']
          : dto.targetType === AuditTargetType.USER
            ? [...legacyUserActions, ...Object.values(AuditAction)]
            : [];
      clauses.push({
        $or: [
          { targetType: dto.targetType },
          ...(oldActions.length
            ? [
                {
                  $and: [{ targetType: null }, { action: { $in: oldActions } }],
                },
              ]
            : []),
        ],
      });
    }
    const filter = {
      ...(clauses.length ? { $and: clauses } : {}),
      ...(Object.keys(bounds).length ? { createdAt: bounds } : {}),
    };
    const [logs, total] = await Promise.all([
      this.model
        .find(filter)
        .select(projection)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * 10)
        .limit(10)
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return {
      items: logs.map(response),
      total,
      page,
      pageSize: 10,
      totalPages: Math.ceil(total / 10),
    };
  }

  // Compatibility envelope delegates to the same filtered query and sanitizer.
  async findAll(
    page = 1,
    limit = 10,
    filters: Omit<ListAuditLogsDto, 'page' | 'limit'> = {},
  ) {
    if (limit !== 10)
      throw new BadRequestException('Audit page size is fixed at 10');
    const result = await this.list({ ...filters, page });
    return {
      data: result.items.map((log) => ({
        _id: log.id,
        action: log.legacyAction ?? log.action,
        canonicalAction: log.action,
        performedBy: log.actorId,
        targetUserId:
          log.targetType === AuditTargetType.USER ||
          log.targetType === AuditTargetType.MODERATOR
            ? log.targetId
            : undefined,
        actorId: log.actorId,
        targetType: log.targetType,
        targetId: log.targetId,
        ...safeMetadata(log.details, log.ipAddress),
        createdAt: log.createdAt,
      })),
      pagination: {
        page: result.page,
        limit: 10,
        total: result.total,
        totalPages: result.totalPages,
      },
    };
  }
}
