import type { ModerationPlan } from './content-moderation.service';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  ModeratedContentType,
  ModerationContentState,
  ModerationReportStatus,
} from './dto/content-moderation.dto';

export const MODERATION_READER = Symbol('Task8ModerationReader');
// Normalized read snapshots only, not Member 6/7's schemas or write APIs.
export interface ModerationReportSnapshot {
  id: string;
  contentType: ModeratedContentType;
  contentId: string;
  reason: string;
  reporterId: string | null;
  status: ModerationReportStatus;
  createdAt: string;
}
export interface ModerationContentSnapshot {
  id: string;
  type: ModeratedContentType;
  authorId: string;
  state: ModerationContentState;
}
// Owner report listing currently supplies createdAt descending only. No stable
// ID tie-break across pages can be claimed until Member 7 adds it.
export interface OpenReportReadRequest {
  status: ModerationReportStatus.OPEN;
  contentType?: ModeratedContentType;
  offset: number;
  limit: 10;
  sort: readonly [readonly ['createdAt', 'desc']];
}
export interface ModerationReader {
  apply(plan: ModerationPlan): Promise<void>;
  listOpenReports(
    query: OpenReportReadRequest,
  ): Promise<{ items: readonly ModerationReportSnapshot[]; total: number }>;
  findReport(id: string): Promise<ModerationReportSnapshot | null>;
  findContent(
    type: ModeratedContentType,
    id: string,
  ): Promise<ModerationContentSnapshot | null>;
}
@Injectable()
export class UnavailableModerationReader implements ModerationReader {
  async apply(): Promise<never> { return this.blocked(); }
  async listOpenReports(_query: OpenReportReadRequest): Promise<never> {
    return this.blocked();
  }
  async findReport(_id: string): Promise<never> {
    return this.blocked();
  }
  async findContent(_type: ModeratedContentType, _id: string): Promise<never> {
    return this.blocked();
  }
  private blocked(): never {
    throw new ServiceUnavailableException(
      'GEN-10 content/report owner interfaces are missing',
    );
  }
}
