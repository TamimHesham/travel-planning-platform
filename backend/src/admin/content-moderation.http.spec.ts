import { isolateAdminPersistence } from '../../test/admin-offline-persistence';
import { BlogModule } from '../blog/blog.module';
import { ReportsService } from '../blog/reports.service';
import { INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { Types } from 'mongoose';
import { AdminModule } from './admin.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';
import { UserRole, UserStatus } from '../users/schemas/user.schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AirlinesModule } from '../airlines/airlines.module';
import { AirlinesService } from '../airlines/airlines.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ContentModerationService } from './content-moderation.service';
import { MODERATION_READER } from './content-moderation.reader';
import { OwnerModerationReader } from './content-moderation.owner-reader';
import { createReportStore } from '../../test/helpers/content-moderation.fixture';
const fixture = createReportStore();
const actorId = '507f1f77bcf86cd799439011';
let actor: Record<string, any>;
const users = {
  findById: jest.fn(async () => actor),
  updateLastActivity: jest.fn(async () => true),
};
const forbidden = jest.fn(() => {
  throw new Error(
    'GEN-10 must not open transactions or write owner/audit infrastructure',
  );
});
const connection = {
  model: forbidden,
  collection: forbidden,
  startSession: forbidden,
};
const audit = { create: forbidden, record: jest.fn(async () => ({})) };
@Module({
  providers: [{ provide: UsersService, useValue: users }],
  exports: [UsersService],
})
class OfflineUsersModule {}

// GEN-10 report reads remain offline in unrelated regression suites.
@Module({
  providers: [{ provide: ReportsService, useValue: fixture.service }],
  exports: [ReportsService],
})
class OfflineBlogModule {}

@Module({
  providers: [{ provide: AirlinesService, useValue: { findOne: forbidden } }],
  exports: [AirlinesService],
})
class OfflineAirlinesModule {}
@Module({
  providers: [
    { provide: NotificationsService, useValue: { create: forbidden } },
  ],
  exports: [NotificationsService],
})
class OfflineNotificationsModule {}
@Module({
  imports: [
    UsersModule,
    JwtModule.register({ secret: 'acc17-offline-only-key' }),
  ],
  providers: [JwtAuthGuard, RolesGuard],
  exports: [JwtModule, JwtAuthGuard, RolesGuard],
})
class OfflineAuthModule {}
@Module({
  providers: [
    { provide: AuditLogsService, useValue: audit },
    { provide: getConnectionToken(), useValue: connection },
  ],
  exports: [AuditLogsService, getConnectionToken()],
})
class OfflineAuditModule {}

describe('GEN-10 actual guarded HTTP, real ReportsService and offline persistence', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let service: ContentModerationService;
  beforeAll(async () => {
    const module = await isolateAdminPersistence(
      Test.createTestingModule({ imports: [AdminModule] }),
    )
      .overrideModule(BlogModule)
      .useModule(OfflineBlogModule)
      .overrideModule(UsersModule)
      .useModule(OfflineUsersModule)
      .overrideModule(AuthModule)
      .useModule(OfflineAuthModule)
      .overrideModule(AirlinesModule)
      .useModule(OfflineAirlinesModule)
      .overrideModule(NotificationsModule)
      .useModule(OfflineNotificationsModule)
      .overrideModule(AuditLogsModule)
      .useModule(OfflineAuditModule)
      .compile();
    expect(module.get(MODERATION_READER)).toBeInstanceOf(OwnerModerationReader);
    service = module.get(ContentModerationService);
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useLogger(false);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    jwt = module.get(JwtService);
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    fixture.reset();
    actor = {
      _id: new Types.ObjectId(actorId),
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      tokenVersion: 1,
      mustChangePassword: false,
    };
    users.updateLastActivity.mockResolvedValue(true);
  });
  afterEach(() => {
    expect(forbidden).not.toHaveBeenCalled();
    expect(fixture.store.writes).not.toHaveBeenCalled();
  });
  function cookie(version = 1) {
    return `access_token=${jwt.sign({ sub: actorId, tokenVersion: version }, { expiresIn: '5m' })}`;
  }
  function get(query: Record<string, unknown> = {}) {
    return request(app.getHttpServer())
      .get('/api/admin/reports')
      .set('Cookie', cookie())
      .query(query);
  }
  function resolve(
    decision = 'dismiss',
    id = String(fixture.store.rows[0]._id),
    extra: Record<string, unknown> = {},
  ) {
    return request(app.getHttpServer())
      .patch(`/api/admin/reports/${id}/resolve`)
      .set('Cookie', cookie())
      .send({ decision, ...extra });
  }
  function direct(
    type = 'post',
    decision = 'hide',
    id = String(fixture.store.rows[0].targetId),
  ) {
    return request(app.getHttpServer())
      .patch(`/api/admin/content/${type}/${id}`)
      .set('Cookie', cookie())
      .send({ decision });
  }
  it('lists real pending reports as canonical open with fixed10 pagination and safe fields', async () => {
    const response = await get().expect(200);
    expect(response.body).toMatchObject({
      total: 21,
      page: 1,
      pageSize: 10,
      totalPages: 3,
    });
    expect(response.body.items).toHaveLength(10);
    expect(response.body.items[0].id).toBe(String(fixture.store.rows[20]._id));
    expect(response.body.items.every((row: any) => row.status === 'open')).toBe(
      true,
    );
    expect(Object.keys(response.body.items[0]).sort()).toEqual([
      'contentId',
      'contentType',
      'createdAt',
      'id',
      'reason',
      'reporterId',
      'status',
    ]);
    expect(JSON.stringify(response.body)).not.toContain('private-');
    expect(fixture.store.find).toHaveBeenCalledWith({ status: 'pending' });
    expect(fixture.store.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
  });
  it('applies owner type filter and page offset before fixed10 limiting', async () => {
    const response = await get({
      contentType: 'post',
      page: '2',
      status: 'open',
    }).expect(200);
    expect(response.body).toMatchObject({
      total: 11,
      page: 2,
      pageSize: 10,
      totalPages: 2,
    });
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].contentType).toBe('post');
    expect(fixture.store.find).toHaveBeenCalledWith({
      status: 'pending',
      targetType: 'post',
    });
    expect(fixture.store.skip).toHaveBeenCalledWith(10);
    expect(fixture.store.limit).toHaveBeenCalledWith(10);
  });
  it('returns honest empty and out-of-range pages from owner counts', async () => {
    const response = await get({ page: 4 }).expect(200);
    expect(response.body.items).toEqual([]);
    expect(response.body.total).toBe(21);
    fixture.store.rows = [];
    expect((await get().expect(200)).body.total).toBe(0);
  });
  it('supports a deleted reporter without returning user profile fields', async () => {
    fixture.store.rows[20].reporter = null;
    expect((await get().expect(200)).body.items[0].reporterId).toBeNull();
  });
  it.each(['review', 'itinerary'])(
    'lists %s reports',
    async (contentType) => {
      fixture.store.rows[20].targetType = contentType;
      const response = await get({ contentType }).expect(200);
      expect(response.body.items).toEqual([expect.objectContaining({ contentType })]);
    },
  );
  it.each([
    { page: 0 },
    { page: '-1' },
    { page: '1e2' },
    { page: '1.5' },
    { page: '9007199254740991' },
    { page: ['1', '2'] },
    { status: 'pending' },
    { status: 'resolved' },
    { contentType: 'hotel' },
    { limit: 10 },
    { pageSize: 10 },
    { sort: 'reason' },
    { reporterId: actorId },
    { 'status[$ne]': 'pending' },
  ])('validates report filters', async (query) => {
    await get(query).expect(400);
    expect(fixture.store.find).not.toHaveBeenCalled();
  });
  it('redacts owner listing errors and malformed projections', async () => {
    fixture.store.failList = true;
    let response = await get().expect(502);
    expect(JSON.stringify(response.body)).not.toContain('private');
    fixture.store.failList = false;
    fixture.store.rows[20].status = 'pending';
    fixture.store.rows[20].reason = { content: 'private-content' };
    response = await get().expect(502);
    expect(JSON.stringify(response.body)).not.toContain('private-content');
  });
  it.each(['dismiss', 'hide', 'delete'])(
    'resolves and audits a report with %s',
    async (decision) => {
      await resolve(decision).expect(200);
      expect(fixture.store.rows[0].status).toBe(decision === 'dismiss' ? 'dismissed' : decision === 'hide' ? 'hidden' : 'deleted');
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: decision }), fixture.session);
      expect(fixture.content.moderate).toHaveBeenCalledTimes(decision === 'dismiss' ? 0 : 1);
      await resolve(decision).expect(409);
    },
  );
  it.each(['post', 'comment', 'review', 'itinerary'])(
    'moderates and audits %s directly',
    async (type) => {
      await direct(type, 'hide').expect(200);
      await direct(type, 'delete').expect(200);
      expect(audit.record).toHaveBeenCalledTimes(2);
      expect(fixture.content.moderate).toHaveBeenCalledTimes(2);
    },
  );
  it.each(['approve', 'unhide', ''])(
    'rejects invalid report action %s',
    async (action) => {
      await resolve(action).expect(400);
    },
  );
  it('rejects IDs, target overrides, unsupported content types and invalid direct decisions', async () => {
    await resolve('hide', 'invalid').expect(400);
    await resolve('hide', String(fixture.store.rows[0]._id), {
      reportId: actorId,
    }).expect(400);
    await direct('hotel').expect(400);
    await direct('post', 'dismiss').expect(400);
    await direct('post', 'hide', 'bad').expect(400);
  });
  it('preserves not-found/resolved checks and redacts failed owner lookup', async () => {
    await resolve('dismiss', actorId).expect(404);
    fixture.store.rows[0].status = 'dismissed';
    await resolve().expect(409);
    fixture.store.failFind = true;
    const response = await resolve().expect(502);
    expect(JSON.stringify(response.body)).not.toContain('private');
  });
  it('leaves the report open when audit persistence fails', async () => {
    audit.record.mockRejectedValueOnce(new Error('audit unavailable'));
    await resolve('dismiss').expect(500);
    expect(fixture.store.rows[0].status).toBe('pending');
    await resolve('dismiss').expect(200);
  });
  it.each([
    '/api/admin/reports',
    '/api/admin/reports/507f1f77bcf86cd799439012/resolve',
    '/api/admin/content/post/507f1f77bcf86cd799439013',
  ])('requires authentication on %s', async (path) => {
    const req =
      path === '/api/admin/reports'
        ? request(app.getHttpServer()).get(path)
        : request(app.getHttpServer()).patch(path);
    await req.send({ decision: 'hide' }).expect(401);
  });
  it.each(Object.values(UserRole).filter((role) => role !== UserRole.ADMIN))(
    'forbids %s on every moderation route',
    async (role) => {
      actor.role = role;
      await get().expect(403);
      await resolve().expect(403);
      await direct().expect(403);
      expect(fixture.store.find).not.toHaveBeenCalled();
      expect(fixture.model.findById).not.toHaveBeenCalled();
    },
  );
  it.each([UserStatus.SUSPENDED, UserStatus.DELETED])(
    'rejects inactive admin %s',
    async (status) => {
      actor.status = status;
      await get().expect(401);
      await resolve().expect(401);
      await direct().expect(401);
    },
  );
  it('preserves revoked, forced-change and inactivity restrictions', async () => {
    actor.tokenVersion = 2;
    await get().expect(401);
    actor.tokenVersion = 1;
    actor.mustChangePassword = true;
    await get().expect(403);
    actor.mustChangePassword = false;
    users.updateLastActivity.mockResolvedValue(false);
    await get().expect(401);
  });
  it('documents successful report and direct moderation operations', () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    expect(doc.paths['/api/admin/reports'].get!.responses).toHaveProperty(
      '200',
    );
    for (const path of [
      '/api/admin/reports/{reportId}/resolve',
      '/api/admin/content/{contentType}/{contentId}',
    ]) {
      const op = doc.paths[path].patch!;
      expect(op.security).toContainEqual({ access_token: [] });
      expect(op.responses).toHaveProperty('200');
    }
    expect(doc.components?.schemas?.OpenReportResponseDto).toBeDefined();
    expect(JSON.stringify(doc.paths['/api/admin/reports'])).not.toContain(
      'private-',
    );
  });
});
