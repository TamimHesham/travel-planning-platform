import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';

import {
  AuditLog,
  AuditLogDocument,
} from './schemas/audit-log.schema';

export interface CreateAuditLogDto {
  action: string;
  performedBy: string;
  targetUserId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
  ) {}

  // Record an administrative action
  async create(
  data: CreateAuditLogDto,
  session?: ClientSession,
): Promise<AuditLog> {
  if (session) {
    const [log] = await this.auditLogModel.create([data], { session });
    return log;
  }

  return this.auditLogModel.create(data);
}

  // Retrieve audit logs with pagination
  async findAll(page = 1, limit = 10) {
    const skip = (page - 1) * limit;

    const [logs, total] = await Promise.all([
      this.auditLogModel
        .find()
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),

      this.auditLogModel.countDocuments(),
    ]);

    return {
      data: logs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}