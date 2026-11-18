import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UsersService } from '../users/users.service';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import { RecordAuditLogDto } from '../audit-logs/dto/audit-log.dto';
import { AdminPlanningTestModule as AdminModule } from '../../test/helpers/admin-planning-test.module';
import { ContentModerationService } from './content-moderation.service';
import {
  MODERATION_READER,
  UnavailableModerationReader,
} from './content-moderation.reader';
import {
  DirectContentModerationDto,
  ListOpenReportsDto,
  ModeratedContentType,
  ModerationContentState,
  ModerationDecision,
  ModerationReportStatus,
  ModerationResultDto,
  OpenReportPageDto,
  ResolveReportDto,
} from './dto/content-moderation.dto';

const actorId = '507f1f77bcf86cd799439011',
  reportId = '507f1f77bcf86cd799439012';
const contentId = '507f1f77bcf86cd799439013',
  authorId = '507f1f77bcf86cd799439014';
function setup(type = ModeratedContentType.POST) {
  const actor = { role: UserRole.ADMIN, status: UserStatus.ACTIVE };
  const report = {
    id: reportId,
    contentType: type,
    contentId,
    reason: 'Reported content',
    reporterId: authorId,
    status: ModerationReportStatus.OPEN,
    createdAt: '2026-11-13T10:00:00Z',
  };
  const content = {
    id: contentId,
    type,
    authorId,
    state: ModerationContentState.AVAILABLE,
  };
  const users = { findById: jest.fn().mockResolvedValue(actor) };
  const reader = {
    listOpenReports: jest
      .fn()
      .mockResolvedValue({ items: [report], total: 11 }),
    findReport: jest.fn().mockResolvedValue(report),
    findContent: jest.fn().mockResolvedValue(content),
  };
  return {
    service: new ContentModerationService(
      users as unknown as UsersService,
      reader,
    ),
    users,
    reader,
    actor,
    report,
    content,
  };
}

describe('GEN-10 open report listing (offline)', () => {
  it('defaults to open reports, fixed pages of 10 and stable newest-first sort', async () => {
    const { service, reader, report } = setup();
    expect(await service.listReports(actorId)).toEqual({
      items: [report],
      total: 11,
      page: 1,
      pageSize: 10,
      totalPages: 2,
    });
    expect(reader.listOpenReports).toHaveBeenCalledWith({
      status: 'open',
      offset: 0,
      limit: 10,
      sort: [
        ['createdAt', 'desc'],
        ['id', 'desc'],
      ],
    });
  });
  it.each(Object.values(ModeratedContentType))(
    'supports %s filters without accessing content bodies',
    async (contentType) => {
      const { service, reader } = setup(contentType);
      await service.listReports(actorId, {
        contentType,
        page: '2',
        status: 'open',
      });
      expect(reader.listOpenReports).toHaveBeenCalledWith({
        contentType,
        status: 'open',
        offset: 10,
        limit: 10,
        sort: [
          ['createdAt', 'desc'],
          ['id', 'desc'],
        ],
      });
      expect(reader.findContent).not.toHaveBeenCalled();
    },
  );
  it.each([
    { status: 'resolved' },
    { status: 'closed' },
    { contentType: 'hotel' },
    { contentType: ['post'] },
    { page: 0 },
    { page: -1 },
    { page: 1.5 },
    { page: true },
    { page: '' },
    { page: [1] },
    { page: Number.MAX_SAFE_INTEGER },
    { page: null },
    { pageSize: 100 },
    { sort: 'reason' },
  ])('rejects invalid filters before account/content reads', async (input) => {
    const { service, users, reader } = setup();
    await expect(service.listReports(actorId, input)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(users.findById).not.toHaveBeenCalled();
    expect(reader.listOpenReports).not.toHaveBeenCalled();
  });
  it('handles empty/out-of-range pages and excludes private owner fields', async () => {
    const { service, reader, report } = setup();
    reader.listOpenReports
      .mockResolvedValueOnce({ items: [], total: 0 })
      .mockResolvedValueOnce({ items: [], total: 11 })
      .mockResolvedValueOnce({
        items: [
          {
            ...report,
            reporterEmail: 'private@example.test',
            token: 'synthetic-token',
            contentBody: 'private-body',
          },
        ],
        total: 1,
      });
    expect(await service.listReports(actorId)).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 0,
    });
    expect((await service.listReports(actorId, { page: 3 })).items).toEqual([]);
    const result = await service.listReports(actorId);
    expect(result.items).toEqual([report]);
    expect(JSON.stringify(result)).not.toContain('private');
    expect(JSON.stringify(result)).not.toContain('synthetic');
  });
  it.each([
    'resolved',
    'wrong-filter',
    'invalid-total',
    'oversized',
    'private-object',
  ])('rejects malformed/mismatched owner listing: %s', async (kind) => {
    const { service, reader, report } = setup();
    const value = { ...report };
    if (kind === 'resolved') value.status = ModerationReportStatus.RESOLVED;
    if (kind === 'wrong-filter')
      value.contentType = ModeratedContentType.COMMENT;
    if (kind === 'private-object')
      Object.assign(value, { reason: { token: 'must-not-leak' } });
    reader.listOpenReports.mockResolvedValueOnce({
      items: kind === 'oversized' ? Array(11).fill(value) : [value],
      total: kind === 'invalid-total' ? -1 : 11,
    });
    await expect(
      service.listReports(actorId, { contentType: 'post' }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});

describe('GEN-10 report resolution and direct-action planning', () => {
  it('dismisses a report without loading, hiding, deleting or unhiding its content', async () => {
    const { service, reader } = setup();
    const plan = await service.prepareReportResolution(actorId, {
      reportId,
      decision: 'dismiss',
    });
    expect(plan).toEqual({
      reportId,
      contentType: 'post',
      contentId,
      decision: 'dismiss',
      resolveReport: true,
      contentChange: 'none',
      visibilityRestriction: 'unchanged',
      audit: {
        actorId,
        action: 'dismiss',
        targetType: 'report',
        targetId: reportId,
      },
    });
    expect(reader.findContent).not.toHaveBeenCalled();
  });
  it.each(
    Object.values(ModeratedContentType).flatMap((type) =>
      [ModerationDecision.HIDE, ModerationDecision.DELETE].map(
        (decision) => [type, decision] as const,
      ),
    ),
  )(
    'plans %s/%s report resolution with safe audit metadata',
    async (type, decision) => {
      const { service, reader, content, report } = setup(type);
      Object.freeze(content);
      Object.freeze(report);
      const plan = await service.prepareReportResolution(actorId, {
        reportId,
        decision,
      });
      expect(plan).toEqual({
        reportId,
        contentType: type,
        contentId,
        decision,
        resolveReport: true,
        contentChange: decision,
        visibilityRestriction:
          decision === 'hide' ? 'author_and_admins_only' : 'no_access',
        audit: {
          actorId,
          action: decision,
          targetType: type,
          targetId: contentId,
        },
      });
      expect(
        validateSync(plainToInstance(RecordAuditLogDto, plan.audit)),
      ).toHaveLength(0);
      expect(reader.findContent).toHaveBeenCalledWith(type, contentId);
      expect(content.state).toBe('available');
      expect(report.status).toBe('open');
    },
  );
  it.each(Object.values(ModeratedContentType))(
    'allows direct %s hide/delete without requiring any report',
    async (contentType) => {
      const { service, reader, content } = setup(contentType);
      const hidden = await service.prepareDirectAction(actorId, {
        contentType,
        contentId,
        decision: 'hide',
      });
      expect(hidden.reportId).toBeNull();
      expect(hidden.resolveReport).toBe(false);
      expect(hidden.visibilityRestriction).toBe('author_and_admins_only');
      content.state = ModerationContentState.HIDDEN;
      const deleted = await service.prepareDirectAction(actorId, {
        contentType,
        contentId,
        decision: 'delete',
      });
      expect(deleted.contentChange).toBe('delete');
      expect(reader.findReport).not.toHaveBeenCalled();
    },
  );
  it('rejects repeated resolutions and missing reports without content reads', async () => {
    const { service, reader, report } = setup();
    report.status = ModerationReportStatus.RESOLVED;
    await expect(
      service.prepareReportResolution(actorId, {
        reportId,
        decision: 'dismiss',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    reader.findReport.mockResolvedValueOnce(null);
    await expect(
      service.prepareReportResolution(actorId, { reportId, decision: 'hide' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(reader.findContent).not.toHaveBeenCalled();
  });
  it('handles stale/missing content without fabricating success and still permits dismissal', async () => {
    const { service, reader, content } = setup();
    reader.findContent.mockResolvedValueOnce(null);
    await expect(
      service.prepareReportResolution(actorId, { reportId, decision: 'hide' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    content.state = ModerationContentState.DELETED;
    await expect(
      service.prepareDirectAction(actorId, {
        contentType: 'post',
        contentId,
        decision: 'delete',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      (
        await service.prepareReportResolution(actorId, {
          reportId,
          decision: 'dismiss',
        })
      ).contentChange,
    ).toBe('none');
  });
  it('rejects repeated hide but does not confuse hidden with public/private owner visibility', async () => {
    const { service, content } = setup(ModeratedContentType.ITINERARY);
    content.state = ModerationContentState.HIDDEN;
    await expect(
      service.prepareDirectAction(actorId, {
        contentType: 'itinerary',
        contentId,
        decision: 'hide',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it.each([
    {},
    { reportId: 'invalid', decision: 'hide' },
    { reportId, decision: 'approve' },
    { reportId, decision: 'unhide' },
    { reportId, decision: null },
    { reportId, decision: 'hide', contentId },
    { reportId, decision: 'delete', actorId },
  ])('rejects invalid/overridden report decisions', async (input) => {
    const { service, reader } = setup();
    await expect(
      service.prepareReportResolution(actorId, input),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(reader.findReport).not.toHaveBeenCalled();
  });
  it.each([
    { contentType: 'hotel', contentId, decision: 'hide' },
    { contentType: 'post', contentId, decision: 'dismiss' },
    { contentType: 'post', contentId: 'invalid', decision: 'delete' },
    { contentType: 'post', contentId, decision: 'hide', authorId },
    { contentType: 'post', contentId, decision: 'hide', state: 'available' },
  ])(
    'rejects unsupported direct actions and owner-state overrides',
    async (input) => {
      const { service, reader } = setup();
      await expect(
        service.prepareDirectAction(actorId, input),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(reader.findContent).not.toHaveBeenCalled();
    },
  );
  it('rejects mismatched content/report identities from adapters', async () => {
    const { service, reader, content, report } = setup();
    reader.findReport.mockResolvedValueOnce({ ...report, id: authorId });
    await expect(
      service.prepareReportResolution(actorId, {
        reportId,
        decision: 'dismiss',
      }),
    ).rejects.toBeInstanceOf(BadGatewayException);
    reader.findContent.mockResolvedValueOnce({ ...content, type: 'itinerary' });
    await expect(
      service.prepareDirectAction(actorId, {
        contentType: 'post',
        contentId,
        decision: 'delete',
      }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
  it('blocks actual report resolution and direct writes without claiming audit success', async () => {
    const { service, report, content } = setup();
    await expect(
      service.resolveReport(actorId, { reportId, decision: 'dismiss' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      service.moderateContent(actorId, {
        contentType: 'post',
        contentId,
        decision: 'hide',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(report.status).toBe('open');
    expect(content.state).toBe('available');
  });
  it('compares and queries valid ObjectIds canonically rather than rejecting uppercase hex', async () => {
    const { service, reader } = setup();
    const plan = await service.prepareReportResolution(actorId.toUpperCase(), {
      reportId: reportId.toUpperCase(),
      decision: 'hide',
    });
    expect(reader.findReport).toHaveBeenCalledWith(reportId);
    expect(plan.audit.actorId).toBe(actorId);
    const direct = await service.prepareDirectAction(actorId, {
      contentType: 'post',
      contentId: contentId.toUpperCase(),
      decision: 'delete',
    });
    expect(reader.findContent).toHaveBeenCalledWith('post', contentId);
    expect(direct.contentId).toBe(contentId);
  });
});

describe('GEN-10 authorization assumptions and dependency errors', () => {
  it.each([null, undefined, 'invalid', {}, [actorId]])(
    'rejects invalid actor identities without owner calls',
    async (id) => {
      const { service, reader, users } = setup();
      await expect(service.listReports(id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(users.findById).not.toHaveBeenCalled();
      expect(reader.listOpenReports).not.toHaveBeenCalled();
    },
  );
  it.each([
    null,
    { role: UserRole.TRAVELER, status: UserStatus.ACTIVE },
    { role: UserRole.MODERATOR, status: UserStatus.ACTIVE },
    { role: UserRole.ADMIN, status: UserStatus.SUSPENDED },
    { role: UserRole.ADMIN, status: UserStatus.DELETED },
  ])(
    'rejects non-admin/inactive/missing actors before content reads',
    async (actor) => {
      const { service, users, reader } = setup();
      users.findById.mockResolvedValue(actor);
      await expect(service.listReports(actorId)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(
        service.prepareReportResolution(actorId, {
          reportId,
          decision: 'hide',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.prepareDirectAction(actorId, {
          contentType: 'post',
          contentId,
          decision: 'delete',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(reader.listOpenReports).not.toHaveBeenCalled();
      expect(reader.findReport).not.toHaveBeenCalled();
      expect(reader.findContent).not.toHaveBeenCalled();
    },
  );
  it.each(['actor', 'list', 'report', 'content'])(
    'redacts source errors from %s reads',
    async (source) => {
      const { service, users, reader } = setup();
      const error = new Error('synthetic-secret-private-content');
      if (source === 'actor') users.findById.mockRejectedValueOnce(error);
      if (source === 'list')
        reader.listOpenReports.mockRejectedValueOnce(error);
      if (source === 'report') reader.findReport.mockRejectedValueOnce(error);
      if (source === 'content') reader.findContent.mockRejectedValueOnce(error);
      const promise =
        source === 'actor' || source === 'list'
          ? service.listReports(actorId)
          : source === 'report'
            ? service.prepareReportResolution(actorId, {
                reportId,
                decision: 'hide',
              })
            : service.prepareDirectAction(actorId, {
                contentType: 'post',
                contentId,
                decision: 'hide',
              });
      await expect(promise).rejects.toThrow('Moderation owner read failed');
    },
  );
  it('compiles missing-dependency defaults and Swagger models without HTTP paths', async () => {
    const { users } = setup();
    const module = await Test.createTestingModule({ imports: [AdminModule] })
      .overrideProvider(UsersService)
      .useValue(users)
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .compile();
    try {
      expect(module.get(MODERATION_READER)).toBeInstanceOf(
        UnavailableModerationReader,
      );
      const service = module.get(ContentModerationService);
      await expect(service.listReports(actorId)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      await expect(
        service.prepareReportResolution(actorId, {
          reportId,
          decision: 'hide',
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(
        service.prepareDirectAction(actorId, {
          contentType: 'post',
          contentId,
          decision: 'delete',
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      const app = module.createNestApplication();
      try {
        const doc = SwaggerModule.createDocument(
          app,
          new DocumentBuilder()
            .setTitle('GEN-10 offline')
            .setVersion('1')
            .build(),
          {
            extraModels: [
              ListOpenReportsDto,
              ResolveReportDto,
              DirectContentModerationDto,
              OpenReportPageDto,
              ModerationResultDto,
            ],
          },
        );
        expect(doc.paths).toEqual({});
        expect(JSON.stringify(doc)).not.toContain('passwordHash');
        expect(doc.components?.schemas?.ModerationResultDto).toBeDefined();
      } finally {
        await app.close();
      }
    } finally {
      await module.close();
    }
  });
});
