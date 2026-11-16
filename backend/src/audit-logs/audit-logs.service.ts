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
    actorId: log.actorId.toString(),
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId.toString(),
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
  async record(input: unknown): Promise<AuditLogResponseDto> {
    const dto = validated(RecordAuditLogDto, input);
    const log = await this.model.create({
      actorId: new Types.ObjectId(dto.actorId),
      action: dto.action,
      targetType: dto.targetType,
      targetId: new Types.ObjectId(dto.targetId),
    });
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
}
