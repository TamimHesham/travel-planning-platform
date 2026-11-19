import {
  BadGatewayException,
  NotFoundException,
} from '@nestjs/common';
import { BlogService } from '../blog/blog.service';
import { CommentsService } from '../blog/comments.service';
import { BlogController } from '../blog/blog.controller';
import {
  OwnerModerationReader,
  mapOwnerReport,
} from './content-moderation.owner-reader';
import { ContentModerationService } from './content-moderation.service';
import {
  ModeratedContentType,
  ModerationReportStatus,
} from './dto/content-moderation.dto';
import { ReportStatus } from '../blog/schemas/report.schema';
import {
  createReportStore,
  moderationActorId,
  moderationContentId,
  moderationReporterId,
} from '../../test/helpers/content-moderation.fixture';
import { UserRole, UserStatus } from '../users/schemas/user.schema';

describe('GEN-10 actual exported report reads and canonical adapter', () => {
  const fixture = createReportStore();
  const reader = new OwnerModerationReader(fixture.service, { record: jest.fn() } as never);
  beforeEach(() => {
    jest.clearAllMocks();
    fixture.reset();
  });
  afterEach(() => expect(fixture.store.writes).not.toHaveBeenCalled());
  const query = {
    status: ModerationReportStatus.OPEN as const,
    offset: 0,
    limit: 10 as const,
    sort: [['createdAt', 'desc']] as const,
  };
  it('uses real ReportsService.findAll with pending filter, fixed pagination, count and no content queries', async () => {
    const page = await reader.listOpenReports(query);
    expect(page.items).toHaveLength(10);
    expect(page.total).toBe(21);
    expect(fixture.store.find).toHaveBeenCalledWith({ status: 'pending' });
    expect(fixture.store.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(fixture.store.limit).toHaveBeenCalledWith(10);
    expect(fixture.store.populate).toHaveBeenCalledWith(
      'reporter',
      'name firstName lastName username',
    );
    expect(page.items[0]).toMatchObject({
      status: 'open',
      reporterId: moderationReporterId,
    });
    expect(JSON.stringify(page)).not.toContain('private-');
  });
  it('maps page offsets and post/comment filters into the actual owner query', async () => {
    const result = await reader.listOpenReports({
      ...query,
      offset: 10,
      contentType: ModeratedContentType.POST,
    });
    expect(fixture.store.skip).toHaveBeenCalledWith(10);
    expect(fixture.store.find).toHaveBeenCalledWith({
      status: 'pending',
      targetType: 'post',
    });
    expect(result.total).toBe(11);
    expect(result.items).toHaveLength(1);
  });
  it.each([
    [ReportStatus.PENDING, 'open'],
    [ReportStatus.DISMISSED, 'resolved'],
    [ReportStatus.HIDDEN, 'resolved'],
    [ReportStatus.DELETED, 'resolved'],
  ])('maps owner status %s to %s', async (status, expected) => {
    fixture.store.rows[0].status = status;
    expect(
      (await reader.findReport(String(fixture.store.rows[0]._id)))!.status,
    ).toBe(expected);
  });
  it('handles populated, unpopulated and deleted reporters without exposing profiles', () => {
    const row = fixture.store.rows[0];
    expect(mapOwnerReport(row).reporterId).toBe(moderationReporterId);
    expect(
      mapOwnerReport({ ...row, reporter: row.reporter._id }).reporterId,
    ).toBe(moderationReporterId);
    expect(
      mapOwnerReport({ ...row, reporter: moderationReporterId }).reporterId,
    ).toBe(moderationReporterId);
    expect(mapOwnerReport({ ...row, reporter: null }).reporterId).toBeNull();
  });
  it('maps real owner not-found to null and preserves failures for safe service redaction', async () => {
    expect(await reader.findReport(moderationActorId)).toBeNull();
    fixture.store.failFind = true;
    await expect(reader.findReport(moderationActorId)).rejects.toThrow();
  });
  it.each([ModeratedContentType.REVIEW, ModeratedContentType.ITINERARY])(
    'reads %s report filters through the report owner',
    async (contentType) => {
      fixture.store.rows[0].targetType = contentType;
      const result = await reader.listOpenReports({ ...query, contentType });
      expect(result.items).toEqual([expect.objectContaining({ contentType })]);
    },
  );
  it.each(Object.values(ModeratedContentType))(
    'returns an allowlisted snapshot for %s',
    async (type) => {
      expect(await reader.findContent(type, moderationContentId)).toEqual({
        id: moderationContentId, authorId: moderationReporterId, type, state: 'available',
      });
    },
  );
  it.each([
    { status: 'unknown' },
    { targetType: 'hotel' },
    { _id: 'bad' },
    { reporter: {} },
    { reason: null },
  ])('rejects incompatible owner fields', (override) => {
    expect(() =>
      mapOwnerReport({ ...fixture.store.rows[0], ...override }),
    ).toThrow(BadGatewayException);
  });
  it('applies a valid dismissal without changing the associated content', async () => {
    const users = {
      findById: async () => ({
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      }),
    };
    const moderation = new ContentModerationService(users as never, reader);
    const resolve = jest.spyOn(fixture.service, 'resolve');
    const plan = await moderation.prepareReportResolution(moderationActorId, {
      reportId: String(fixture.store.rows[0]._id),
      decision: 'dismiss',
    });
    expect(plan.audit).toMatchObject({
      action: 'dismiss',
      targetType: 'report',
    });
    await expect(
      moderation.resolveReport(moderationActorId, {
        reportId: String(fixture.store.rows[0]._id),
        decision: 'dismiss',
      }),
    ).resolves.toMatchObject({ decision: 'dismiss' });
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(fixture.store.rows[0].status).toBe('dismissed');
    expect(fixture.content.moderate).not.toHaveBeenCalled();
    resolve.mockRestore();
  });
});

describe('GEN-10 inspected owner visibility limitations (offline, no media file access)', () => {
  it('owner post service blocks hidden posts for strangers/admin IDs and permits their author', async () => {
    const hidden = {
      _id: moderationContentId,
      author: moderationReporterId,
      status: 'published',
      isHidden: true,
    };
    const model = {
      findById: jest.fn(() => ({ populate: async () => hidden })),
    };
    const blog = new BlogService(
      model as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(blog.getPost(moderationContentId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      blog.getPost(moderationContentId, moderationActorId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(await blog.getPost(moderationContentId, moderationReporterId)).toBe(
      hidden,
    );
  });
  it('owner public comment list excludes hidden comments and rejects hidden parents', async () => {
    const query = { page: 1, limit: 10 };
    const rows = [
      {
        toObject: () => ({ isHidden: false, content: 'public', author: null }),
      },
    ];
    const comments = {
      find: jest.fn(() => ({
        sort: () => ({
          skip: () => ({ limit: () => ({ populate: async () => rows }) }),
        }),
      })),
      countDocuments: async () => 1,
    };
    const posts = {
      findOne: jest.fn().mockResolvedValue({ _id: moderationContentId }),
    };
    const service = new CommentsService(comments as never, posts as never);
    await service.listForPost(moderationContentId, query);
    expect(comments.find).toHaveBeenCalledWith({
      post: moderationContentId,
      isHidden: false,
    });
    posts.findOne.mockResolvedValueOnce(null);
    await expect(
      service.listForPost(moderationContentId, query),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
  it('uses optional authentication for blog media and post visibility', () => {
    expect(
      Reflect.getMetadata('__guards__', BlogController.prototype.serveImage),
    ).toHaveLength(1);
    expect(
      Reflect.getMetadata('__guards__', BlogController.prototype.getPost),
    ).toHaveLength(1);
  });
});
