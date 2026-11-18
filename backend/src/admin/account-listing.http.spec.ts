import { isolateAdminPersistence } from '../../test/admin-offline-persistence';
import { BlogModule } from '../blog/blog.module';
import { ReportsService } from '../blog/reports.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { NotificationsService } from '../notifications/notifications.service';
import { AirlinesModule } from '../airlines/airlines.module';
import { AirlinesService } from '../airlines/airlines.service';
import { INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { Types } from 'mongoose';
import { AdminModule } from './admin.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { AuditLogsService } from '../audit-logs/audit-logs.service';

// Real production controller, Task 8 service, UsersService and guards. Only
// infrastructure modules are substituted: no ConfigModule, Mongoose connection,
// application bootstrap, environment files or background workers are loaded.
const actorId = '507f1f77bcf86cd799439011';
let actor: Record<string, unknown>;
const rows: Record<string, any>[] = Array.from({ length: 25 }, (_, i) => ({
  _id: new Types.ObjectId(i.toString(16).padStart(24, '0')),
  firstName: i === 0 ? 'Amina' : `Person${i}`,
  lastName: i === 0 ? 'Hassan' : i === 1 ? 'Literal.*' : 'Traveler',
  email: `account${i}@example.test`,
  role: Object.values(UserRole)[i % Object.values(UserRole).length],
  status: Object.values(UserStatus)[i % Object.values(UserStatus).length],
  assignedProviderId: i === 2 ? '507f1f77bcf86cd799439012' : undefined,
  createdAt: i === 24 ? undefined : new Date('2026-11-12T10:00:00Z'),
  updatedAt: i === 24 ? undefined : new Date('2026-11-13T10:00:00Z'),
  passwordHash: 'private-hash',
  refreshTokenHash: 'private-refresh',
  passwordResetTokenHash: 'private-reset',
  tokenVersion: 9,
  phoneNumber: 'private-phone',
  termsAccepted: true,
  futureSecret: 'private-future',
}));

function matches(row: Record<string, any>, filter: Record<string, any>) {
  return (
    (!filter.role || row.role === filter.role) &&
    (!filter.status || row.status === filter.status) &&
    (!filter.$or ||
      filter.$or.some((part: Record<string, RegExp>) =>
        Object.entries(part).some(([field, regex]) =>
          regex.test(String(row[field] ?? '')),
        ),
      ))
  );
}

const queryTrace = {
  select: jest.fn(),
  sort: jest.fn(),
  skip: jest.fn(),
  limit: jest.fn(),
};
const model = {
  find: jest.fn((filter: Record<string, any>) => {
    let start = 0;
    let size = 10;
    const query = {
      select: (projection: string) => {
        queryTrace.select(projection);
        return query;
      },
      sort: (sort: unknown) => {
        queryTrace.sort(sort);
        return query;
      },
      skip: (offset: number) => {
        start = offset;
        queryTrace.skip(offset);
        return query;
      },
      limit: (limit: number) => {
        size = limit;
        queryTrace.limit(limit);
        return query;
      },
      lean: async () =>
        rows
          .filter((row) => matches(row, filter))
          .sort(
            (a, b) =>
              (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0) ||
              b._id.toString().localeCompare(a._id.toString()),
          )
          .slice(start, start + size),
    };
    return query;
  }),
  countDocuments: jest.fn(
    async (filter: Record<string, any>) =>
      rows.filter((row) => matches(row, filter)).length,
  ),
  findById: jest.fn((id: string) => ({
    exec: async () => (id === actorId ? actor : null),
  })),
  // Canonical guard activity updates are simulated in memory only.
  updateOne: jest.fn(async () => ({ matchedCount: 1 })),
};
const connection = {
  startSession: jest.fn(() => {
    throw new Error('ACC-14 must not start a transaction');
  }),
};
const audit = {
  create: jest.fn(() => {
    throw new Error('ACC-14 must not write audit records');
  }),
};

@Module({
  providers: [
    UsersService,
    { provide: getModelToken(User.name), useValue: model },
    { provide: getModelToken(Airline.name), useValue: {} },
  ],
  exports: [UsersService],
})
class OfflineUsersModule {}

// GEN-10 report reads remain offline in unrelated regression suites.
@Module({
  providers: [{ provide: ReportsService, useValue: {} }],
  exports: [ReportsService],
})
class OfflineBlogModule {}

// ACC-15 notification calls are isolated from owner infrastructure in regressions.
@Module({
  providers: [
    { provide: NotificationsService, useValue: { create: async () => ({}) } },
  ],
  exports: [NotificationsService],
})
class OfflineNotificationsModule {}

// ACC-13 adds an owner module import; regressions keep its lookup offline.
@Module({
  providers: [
    {
      provide: AirlinesService,
      useValue: {
        findOne: async (id: string) => ({ _id: new Types.ObjectId(id) }),
      },
    },
  ],
  exports: [AirlinesService],
})
class OfflineAirlinesModule {}

@Module({
  imports: [
    UsersModule,
    JwtModule.register({ secret: 'acc14-offline-test-key-only' }),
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

describe('ACC-14 guarded HTTP integration (offline infrastructure)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  beforeAll(async () => {
    const module = await isolateAdminPersistence(
      Test.createTestingModule({ imports: [AdminModule] }),
    )
      .overrideModule(AirlinesModule)
      .useModule(OfflineAirlinesModule)
      .overrideModule(NotificationsModule)
      .useModule(OfflineNotificationsModule)
      .overrideModule(BlogModule)
      .useModule(OfflineBlogModule)
      .overrideModule(UsersModule)
      .useModule(OfflineUsersModule)
      .overrideModule(AuthModule)
      .useModule(OfflineAuthModule)
      .overrideModule(AuditLogsModule)
      .useModule(OfflineAuditModule)
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useLogger(false);
    await app.init();
    jwt = module.get(JwtService);
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    actor = {
      _id: new Types.ObjectId(actorId),
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      tokenVersion: 3,
      mustChangePassword: false,
    };
    model.updateOne.mockResolvedValue({ matchedCount: 1 });
  });
  function get(
    query: Record<string, any> = {},
    payload: Record<string, unknown> = {},
  ) {
    const token = jwt.sign(
      { sub: actorId, tokenVersion: 3, ...payload },
      { expiresIn: '5m' },
    );
    return request(app.getHttpServer())
      .get('/api/admin/users')
      .set('Cookie', `access_token=${token}`)
      .query(query);
  }

  it('serves the production route with its existing envelope, stable ordering and safe fields', async () => {
    const response = await get().expect(200);
    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 25,
      totalPages: 3,
    });
    expect(response.body.data).toHaveLength(10);
    expect(response.body.data.map((row: { id: string }) => row.id)).toEqual(
      rows
        .slice(14, 24)
        .reverse()
        .map((row) => row._id.toString()),
    );
    expect(queryTrace.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(queryTrace.select).toHaveBeenCalledWith(
      'firstName lastName email role status assignedProviderId createdAt updatedAt',
    );
    expect(queryTrace.limit).toHaveBeenCalledWith(10);
    expect(Object.keys(response.body.data[0]).sort()).toEqual(
      [
        'id',
        'firstName',
        'lastName',
        'email',
        'role',
        'status',
        'assignedProviderId',
        'createdAt',
        'updatedAt',
      ].sort(),
    );
    expect(JSON.stringify(response.body)).not.toContain('private-');
    expect(response.body).not.toHaveProperty('items');
    expect(model.find).toHaveBeenCalledTimes(1);
    expect(connection.startSession).not.toHaveBeenCalled();
    expect(audit.create).not.toHaveBeenCalled();
  });

  it('accepts the legacy limit=10 query and paginates without overlap', async () => {
    const first = await get({ limit: 10 }).expect(200);
    const second = await get({ page: 2 }).expect(200);
    const last = await get({ page: 3 }).expect(200);
    const missing = await get({ page: 4 }).expect(200);
    expect(second.body.pagination.page).toBe(2);
    expect(last.body.data).toHaveLength(5);
    expect(missing.body.data).toEqual([]);
    const ids = [
      ...first.body.data,
      ...second.body.data,
      ...last.body.data,
    ].map((row: { id: string }) => row.id);
    expect(new Set(ids).size).toBe(25);
    const legacy = last.body.data.find(
      (row: { id: string }) => row.id === rows[24]._id.toString(),
    );
    expect(legacy).not.toHaveProperty('createdAt');
    expect(legacy.assignedProviderId).toBeNull();
  });

  it.each([
    [' AMINA ', 0],
    ['hAsSaN', 0],
    ['ACCOUNT0@EXAMPLE.TEST', 0],
    ['Literal.*', 1],
  ])('searches literal name/email text: %s', async (search, index) => {
    const response = await get({ search }).expect(200);
    expect(response.body.data.map((row: { id: string }) => row.id)).toEqual([
      rows[index]._id.toString(),
    ]);
    const filter = model.find.mock.calls[0][0];
    expect(model.countDocuments).toHaveBeenCalledWith(filter);
    expect(filter.$or.map((item: object) => Object.keys(item)[0])).toEqual([
      'firstName',
      'lastName',
      'email',
    ]);
  });
  it('treats whitespace-only search as unrestricted', async () => {
    expect(
      (await get({ search: '   ' }).expect(200)).body.pagination.total,
    ).toBe(25);
    expect(model.find).toHaveBeenCalledWith({});
  });
  it('returns an empty result for an unmatched search', async () => {
    const response = await get({ search: 'not-present' }).expect(200);
    expect(response.body).toEqual({
      data: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });
  });

  it.each(Object.values(UserRole))(
    'filters exact owner role %s, including legacy moderator',
    async (role) => {
      const response = await get({ role }).expect(200);
      expect(response.body.pagination.total).toBe(5);
      expect(
        response.body.data.every(
          (row: { role: UserRole }) => row.role === role,
        ),
      ).toBe(true);
    },
  );
  it.each(Object.values(UserStatus))(
    'includes owner status %s',
    async (status) => {
      const response = await get({ status }).expect(200);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(
        response.body.data.every(
          (row: { status: UserStatus }) => row.status === status,
        ),
      ).toBe(true);
    },
  );
  it('combines search, role and status in the owner query', async () => {
    const response = await get({
      search: 'account2@',
      role: UserRole.HOTEL_MODERATOR,
      status: UserStatus.DELETED,
    }).expect(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].assignedProviderId).toBe(
      rows[2].assignedProviderId,
    );
    expect(model.find.mock.calls[0][0]).toMatchObject({
      role: UserRole.HOTEL_MODERATOR,
      status: UserStatus.DELETED,
    });
  });

  it.each([
    { page: '0' },
    { page: '-1' },
    { page: '1.5' },
    { page: 'bad' },
    { page: '' },
    { page: '1e2' },
    { page: 'Infinity' },
    { page: '9007199254740991' },
    { page: ['1', '2'] },
    { limit: '20' },
    { limit: '0' },
    { limit: '' },
    { limit: ['10', '10'] },
    { search: ['a', 'b'] },
    { search: 'a'.repeat(101) },
    { role: 'unknown' },
    { status: 'unknown' },
    { role: ['admin', 'traveler'] },
    { status: ['active', 'deleted'] },
    { sort: 'passwordHash' },
    { pageSize: 100 },
    { $where: 'bad' },
    { 'role[$ne]': 'admin' },
  ])('rejects invalid HTTP input before account listing: %p', async (query) => {
    await get(query).expect(400);
    expect(model.find).not.toHaveBeenCalled();
    expect(model.countDocuments).not.toHaveBeenCalled();
  });

  it('rejects missing authentication', async () => {
    await request(app.getHttpServer()).get('/api/admin/users').expect(401);
    expect(model.find).not.toHaveBeenCalled();
  });
  it('rejects invalid and expired JWTs', async () => {
    await request(app.getHttpServer())
      .get('/api/admin/users')
      .set('Cookie', 'access_token=invalid')
      .expect(401);
    const expired = jwt.sign(
      { sub: actorId, tokenVersion: 3 },
      { expiresIn: -1 },
    );
    await request(app.getHttpServer())
      .get('/api/admin/users')
      .set('Cookie', `access_token=${expired}`)
      .expect(401);
    expect(model.find).not.toHaveBeenCalled();
  });
  it.each(Object.values(UserRole).filter((role) => role !== UserRole.ADMIN))(
    'rejects authenticated role %s',
    async (role) => {
      actor.role = role;
      await get({}, { role: UserRole.ADMIN }).expect(403);
      expect(model.find).not.toHaveBeenCalled();
    },
  );
  it.each([UserStatus.SUSPENDED, UserStatus.DELETED])(
    'rejects an administrator whose status is %s',
    async (status) => {
      actor.status = status;
      await get().expect(401);
      expect(model.find).not.toHaveBeenCalled();
    },
  );
  it('rejects revoked sessions', async () => {
    await get({}, { tokenVersion: 2 }).expect(401);
    expect(model.find).not.toHaveBeenCalled();
  });
  it('rejects mandatory password change and inactivity expiry', async () => {
    actor.mustChangePassword = true;
    await get().expect(403);
    actor.mustChangePassword = false;
    model.updateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await get().expect(401);
    expect(model.find).not.toHaveBeenCalled();
  });

  it('documents the actual route, fixed pagination, enum filters and response fields', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .addCookieAuth(
          'access_token',
          { type: 'apiKey', in: 'cookie' },
          'access_token',
        )
        .build(),
    );
    const operation = document.paths['/api/admin/users'].get!;
    expect(operation.security).toContainEqual({ access_token: [] });
    expect(operation.responses).toHaveProperty('200');
    expect(operation.responses).toHaveProperty('400');
    expect(operation.responses).toHaveProperty('401');
    expect(operation.responses).toHaveProperty('403');
    expect(operation.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'limit',
          schema: expect.objectContaining({ enum: [10] }),
        }),
        expect.objectContaining({
          name: 'role',
          schema: expect.objectContaining({ enum: Object.values(UserRole) }),
        }),
      ]),
    );
    expect(document.components?.schemas?.AccountListingPageDto).toMatchObject({
      properties: { data: expect.anything(), pagination: expect.anything() },
    });
    expect(document.components?.schemas?.AccountListingItemDto).toMatchObject({
      properties: {
        firstName: expect.anything(),
        lastName: expect.anything(),
        createdAt: expect.anything(),
      },
    });
    expect(
      JSON.stringify(document.components?.schemas?.AccountListingItemDto),
    ).not.toMatch(/password|token|phoneNumber/i);
    expect(document.paths).toHaveProperty('/api/admin/accounts');
  });
});
