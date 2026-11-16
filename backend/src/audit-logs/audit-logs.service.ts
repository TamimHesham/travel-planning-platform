import type { ClientSession } from 'mongoose';
import { AuditAction, AuditTargetType } from './dto/audit-log.dto';

export interface CreateAuditLogDto {
  action: string;
  performedBy: string;
  targetUserId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

const legacyActions: Record<string, AuditAction> = {
  USER_SUSPENDED: AuditAction.SUSPEND,
  USER_REACTIVATED: AuditAction.REACTIVATE,
  USER_PASSWORD_RESET: AuditAction.RESET_PASSWORD,
  MODERATOR_CREATED: AuditAction.CREATE,
};

import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Model, Types } from 'mongoose';
import { AuditLog } from './schemas/audit-log.schema';
import {
  AuditLogResponseDto,
  ListAuditLogsDto,
  RecordAuditLogDto,
} from './dto/audit-log.dto';

function validated<T extends object>(type: new () => T, input: unknown): T {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException('Audit input must be an object');
  }
  if (Object.values(input).some((value) => value === null)) {
    throw new BadRequestException('Audit fields must not be null');
  }
  if (
    type === ListAuditLogsDto &&
    'page' in input &&
    input.page !== undefined &&
    !(
      (typeof input.page === 'number' || typeof input.page === 'string') &&
      /^\d+$/.test(String(input.page))
    )
  ) {
    throw new BadRequestException('page must be a positive integer');
  }
  const dto = plainToInstance(type, input);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  });
  if (errors.length) {
    // Only field names; never echo potentially sensitive rejected values.
    throw new BadRequestException({
      message: 'Invalid audit input',
      fields: errors.map((error) => error.property),
    });
  }
  return dto;
}

function response(
  log: AuditLog & { _id: Types.ObjectId },
): AuditLogResponseDto {
  return {
    id: log._id.toString(),
    actorId: log.actorId?.toString() ?? log.performedBy ?? '',
    action: legacyActions[log.action] ?? log.action,
    targetType: log.targetType ?? (String(log.action) === 'MODERATOR_CREATED' ? AuditTargetType.MODERATOR : AuditTargetType.USER),
    targetId: log.targetId?.toString() ?? log.targetUserId ?? '',
    createdAt: log.createdAt,
  };
}

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectModel(AuditLog.name) private readonly model: Model<AuditLog>,
  ) {}

  // GEN-07: Internal only. Caller must supply the authenticated admin ID after
  // successful authorization. No public logging endpoint or client-supplied actor.
  // Failures propagate; callers must not silently report an audited success.
  async record(input: unknown, session?: ClientSession): Promise<AuditLogResponseDto> {
    const dto = validated(RecordAuditLogDto, input);
    const entry = {
      actorId: new Types.ObjectId(dto.actorId),
      action: dto.action,
      targetType: dto.targetType,
      targetId: new Types.ObjectId(dto.targetId),
    };
    const log = session ? (await this.model.create([entry], { session }))[0] : await this.model.create(entry);
    return response(log);
  }

  // GEN-05/GEN-07: Fixed pages of 10, newest first with a stable ID tie-breaker.
  // HTTP access is blocked pending Member 1's guards.
  async list(input: unknown = {}) {
    const dto = validated(ListAuditLogsDto, input);
    const page = dto.page ?? 1;
    const bounds: { $gte?: Date; $lte?: Date } = {};
    for (const [value, key] of [
      [dto.from, '$gte'],
      [dto.to, '$lte'],
    ] as const) {
      if (value != null) {
        if (
          !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
          !Number.isFinite(Date.parse(value))
        ) {
          throw new BadRequestException(
            'Audit date filters require valid timestamps with timezones',
          );
        }
        bounds[key] = new Date(value);
      }
    }
    if (bounds.$gte && bounds.$lte && bounds.$gte > bounds.$lte) {
      throw new BadRequestException('from must not be after to');
    }
    const filter = {
      ...(dto.actorId ? { actorId: new Types.ObjectId(dto.actorId) } : {}),
      ...(dto.targetId ? { targetId: new Types.ObjectId(dto.targetId) } : {}),
      ...(dto.action ? { action: dto.action } : {}),
      ...(dto.targetType ? { targetType: dto.targetType } : {}),
      ...(Object.keys(bounds).length ? { createdAt: bounds } : {}),
    };
    const [logs, total] = await Promise.all([
      this.model
        .find(filter)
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

  async create(
    data: CreateAuditLogDto,
    session?: ClientSession,
  ): Promise<AuditLog> {
    if (
      !Types.ObjectId.isValid(data.performedBy) ||
      !data.targetUserId ||
      !Types.ObjectId.isValid(data.targetUserId)
    ) {
      throw new BadRequestException('Invalid audit actor or target');
    }

    const action =
      legacyActions[data.action] ??
      Object.values(AuditAction).find((value) => value === data.action);

    if (!action) {
      throw new BadRequestException('Unsupported audit action');
    }

    const assignedProviderId = data.details?.assignedProviderId;

    const entry = {
      actorId: new Types.ObjectId(data.performedBy),
      action,
      targetType:
        data.action === 'MODERATOR_CREATED'
          ? AuditTargetType.MODERATOR
          : AuditTargetType.USER,
      targetId: new Types.ObjectId(data.targetUserId),
      legacyAction: data.action,
      performedBy: data.performedBy,
      targetUserId: data.targetUserId,
      ...(typeof assignedProviderId === 'string'
        ? { details: { assignedProviderId } }
        : {}),
      ...(typeof data.ipAddress === 'string'
        ? { ipAddress: data.ipAddress }
        : {}),
    };

    if (session) {
      const [log] = await this.model.create([entry], { session });
      return log;
    }

    return this.model.create(entry);
  }

  async findAll(page = 1, limit = 10) {
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !Number.isSafeInteger((page - 1) * limit)
    ) {
      throw new BadRequestException('Invalid audit pagination');
    }

    const [logs, total] = await Promise.all([
      this.model
        .find({})
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.model.countDocuments({}).exec(),
    ]);

    return {
      data: logs.map((log) => ({
        _id: log._id,
        action: log.legacyAction ?? log.action,
        performedBy: log.performedBy ?? log.actorId?.toString(),
        targetUserId: log.targetUserId ?? log.targetId?.toString(),
        actorId: log.actorId,
        targetType: log.targetType,
        targetId: log.targetId,
        details: log.details,
        ipAddress: log.ipAddress,
        createdAt: log.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
