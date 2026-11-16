import {
  BadGatewayException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { isMongoId } from 'class-validator';
import { ReportsService } from '../blog/reports.service';
import { ReportStatus, ReportTargetType } from '../blog/schemas/report.schema';
import {
  ModeratedContentType,
  ModerationReportStatus,
} from './dto/content-moderation.dto';
import type {
  ModerationReader,
  ModerationReportSnapshot,
  OpenReportReadRequest,
} from './content-moderation.reader';

function invalid(): never {
  throw new BadGatewayException('Invalid report owner projection');
}
function id(value: unknown): string {
  const text = value instanceof Types.ObjectId ? value.toHexString() : value;
  if (typeof text !== 'string' || !isMongoId(text)) return invalid();
  return text.toLowerCase();
}
// Rebuild fields individually; never serialize an owner document or populated user.
export function mapOwnerReport(input: unknown): ModerationReportSnapshot {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return invalid();
  const row = input as Record<string, unknown>;
  const status =
    row.status === ReportStatus.PENDING
      ? ModerationReportStatus.OPEN
      : [
            ReportStatus.DISMISSED,
            ReportStatus.HIDDEN,
            ReportStatus.DELETED,
          ].includes(row.status as ReportStatus)
        ? ModerationReportStatus.RESOLVED
        : invalid();
  if (
    row.targetType !== ReportTargetType.POST &&
    row.targetType !== ReportTargetType.COMMENT
  )
    return invalid();
  let reporterId: string | null;
  if (row.reporter === null)
    reporterId = null; // populate returned null for a deleted account.
  else if (
    row.reporter &&
    typeof row.reporter === 'object' &&
    !(row.reporter instanceof Types.ObjectId)
  )
    reporterId = id((row.reporter as Record<string, unknown>)._id);
  else reporterId = id(row.reporter);
  const createdAt =
    row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt;
  if (typeof createdAt !== 'string' || typeof row.reason !== 'string')
    return invalid();
  return {
    id: id(row._id),
    contentType: row.targetType as unknown as ModeratedContentType,
    contentId: id(row.targetId),
    reason: row.reason,
    reporterId,
    status,
    createdAt,
  };
}

@Injectable()
export class OwnerModerationReader implements ModerationReader {
  constructor(private readonly reports: ReportsService) {}
  async listOpenReports(query: OpenReportReadRequest) {
    if (
      query.contentType &&
      ![ModeratedContentType.POST, ModeratedContentType.COMMENT].includes(
        query.contentType,
      )
    )
      throw new ServiceUnavailableException(
        'Review/itinerary reports are not supported by the report owner',
      );
    const page = query.offset / 10 + 1;
    const result = await this.reports.findAll({
      page,
      limit: 10,
      status: ReportStatus.PENDING,
      ...(query.contentType
        ? { targetType: query.contentType as unknown as ReportTargetType }
        : {}),
    });
    if (
      !result ||
      !Array.isArray(result.data) ||
      result.data.length > 10 ||
      !Number.isSafeInteger(result.meta?.total) ||
      result.meta.total < result.data.length ||
      result.meta.page !== page ||
      result.meta.limit !== 10
    )
      return invalid();
    return { items: result.data.map(mapOwnerReport), total: result.meta.total };
  }
  async findReport(reportId: string) {
    try {
      return mapOwnerReport(await this.reports.findOne(reportId));
    } catch (error: unknown) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }
  async findContent(_type: ModeratedContentType, _id: string): Promise<never> {
    // No safe exported administrator content snapshot API exists. Never impersonate
    // the author or query owner models to bypass visibility/ownership restrictions.
    throw new ServiceUnavailableException(
      'Administrator content lookup and audited moderation require owner interfaces',
    );
  }
}
