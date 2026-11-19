import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { ModeratedContentStore } from './moderated-content.store';
import { paginate } from './blog.service';
import { CreateReportDto, QueryReportsDto, ReportAction } from './dto/report.dto';
import {
  Report,
  ReportDocument,
  ReportStatus,
  ReportTargetType,
} from './schemas/report.schema';

@Injectable()
export class ReportsService {
  constructor(
    @InjectModel(Report.name) private readonly reportModel: Model<ReportDocument>,
    private readonly content: ModeratedContentStore,
  ) {}

  async create(userId: string, dto: CreateReportDto) {
    const target = await this.content.find(dto.targetType, dto.targetId, true);
    if (!target) throw new NotFoundException(`${dto.targetType} not found`);
    if (target.authorId === userId) {
      throw new BadRequestException('You cannot report your own content');
    }
    try {
      return await this.reportModel.create({
        reporter: new Types.ObjectId(userId),
        targetType: dto.targetType,
        targetId: new Types.ObjectId(dto.targetId),
        reason: dto.reason,
      });
    } catch (error: any) {
      if (error?.code === 11000) {
        throw new ConflictException('You already reported this content');
      }
      throw error;
    }
  }

  async findAll(query: QueryReportsDto) {
    const { page, limit, skip } = paginate(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    if (query.targetType) filter.targetType = query.targetType;
    const [data, total] = await Promise.all([
      this.reportModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate('reporter', 'name firstName lastName username'),
      this.reportModel.countDocuments(filter),
    ]);
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(id: string) {
    const report = await this.reportModel.findById(id);
    if (!report) throw new NotFoundException('Report not found');
    return report;
  }

  findContent(type: ReportTargetType, id: string) {
    return this.content.find(type, id);
  }

  async moderate(type: ReportTargetType, id: string, hide: boolean, session: ClientSession) {
    await this.content.moderate(type, id, hide, session);
  }

  transaction<T>(work: (session: ClientSession) => Promise<T>) {
    return this.reportModel.db.transaction(work);
  }

  async resolve(id: string, adminId: string, action: ReportAction, session: ClientSession) {
    const status = {
      [ReportAction.DISMISS]: ReportStatus.DISMISSED,
      [ReportAction.HIDE]: ReportStatus.HIDDEN,
      [ReportAction.DELETE]: ReportStatus.DELETED,
    }[action];
    const result = await this.reportModel.updateOne(
      { _id: id, status: ReportStatus.PENDING },
      { $set: { status, resolvedBy: new Types.ObjectId(adminId), resolvedAt: new Date() } },
      { session },
    );
    if (!result.matchedCount) throw new ConflictException('Report is already resolved');
  }
}
