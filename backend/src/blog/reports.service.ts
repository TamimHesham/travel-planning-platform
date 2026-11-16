import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BlogService, paginate } from './blog.service';
import { CommentsService } from './comments.service';
import { CreateReportDto, QueryReportsDto, ReportAction } from './dto/report.dto';
import { Comment, CommentDocument } from './schemas/comment.schema';
import { Post, PostDocument } from './schemas/post.schema';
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
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Comment.name) private readonly commentModel: Model<CommentDocument>,
    private readonly blogService: BlogService,
    private readonly commentsService: CommentsService,
  ) {}

  async create(userId: string, dto: CreateReportDto) {
    const target: any =
      dto.targetType === ReportTargetType.POST
        ? await this.postModel.findById(dto.targetId).select('author')
        : await this.commentModel.findById(dto.targetId).select('author');
    if (!target) throw new NotFoundException(`${dto.targetType} not found`);
    if (String(target.author) === userId) {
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
        .sort({ createdAt: -1 })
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

  async resolve(id: string, adminId: string, action: ReportAction) {
    const report = await this.findOne(id);
    if (report.status !== ReportStatus.PENDING) {
      throw new ConflictException('Report was already resolved');
    }
    const targetId = String(report.targetId);
    const isPost = report.targetType === ReportTargetType.POST;

    if (action === ReportAction.HIDE) {
      if (isPost) await this.blogService.adminHidePost(targetId);
      else await this.commentsService.adminHide(targetId);
      report.status = ReportStatus.HIDDEN;
    } else if (action === ReportAction.DELETE) {
      if (isPost) await this.blogService.adminDeletePost(targetId);
      else await this.commentsService.adminDelete(targetId);
      report.status = ReportStatus.DELETED;
    } else {
      report.status = ReportStatus.DISMISSED;
    }

    report.resolvedBy = new Types.ObjectId(adminId);
    report.resolvedAt = new Date();
    await report.save();
    return report;
  }
}
