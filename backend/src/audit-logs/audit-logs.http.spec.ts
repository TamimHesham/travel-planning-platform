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
import { Types } from 'mongoose';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AdminModule } from '../admin/admin.module';
import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuditLog } from './schemas/audit-log.schema';
import { AuditAction, AuditTargetType } from './dto/audit-log.dto';

const actorId = '507f1f77bcf86cd799439011';
const targetId = '507f1f77bcf86cd799439012';
const providerId = '507f1f77bcf86cd799439013';
type Row = Record<string, any>;
let users: Row[] = [];
let logs: Row[] = [];
let failAudit = false;
let failOwner = false;
let session: Row;
const trace = {
  auditCreate: jest.fn(),
  userUpdate: jest.fn(),
  userSave: jest.fn(),
  roleRead: jest.fn(),
  find: jest.fn(),
  count: jest.fn(),
  select: jest.fn(),
  sort: jest.fn(),
  limit: jest.fn(),
};
function same(a: any, b: any): boolean {
  return (
    (a == null && b == null) ||
    (a != null && b != null && String(a) === String(b))
  );
}
// Small infrastructure double for the Mongo operators used by production code.
// Assertions also inspect query/projection/session arguments; this is not a
// substitute for validating MongoDB execution or transaction behavior itself.
function matches(row: Row, filter: Row): boolean {
  return Object.entries(filter).every(([key, value]) => {
    if (key === '$and')
      return (value as Row[]).every((part) => matches(row, part));
    if (key === '$or')
      return (value as Row[]).some((part) => matches(row, part));
    if (
      value instanceof Types.ObjectId ||
      value instanceof Date ||
      value == null ||
      typeof value !== 'object'
    )
      return same(row[key], value);
    if ('$regex' in value)
      return new RegExp(value.$regex, value.$options).test(
        String(row[key] ?? ''),
      );
    return Object.entries(value).every(([op, expected]) => {
      if (op === '$in')
        return (expected as any[]).some((item) => same(row[key], item));
      if (op === '$ne') return !same(row[key], expected);
      if (op === '$gte') return row[key] >= (expected as any);
      if (op === '$lte') return row[key] <= (expected as any);
      if (op === '$gt') return row[key] > (expected as any);
      throw new Error(`Unsupported test operator: ${op}`);
    });
  });
}
function userQuery(read: () => Row | null) {
  const query = {
    select: (_projection: unknown) => {
      trace.roleRead(_projection);
      return query;
    },
    session: (_session: unknown) => {
      if (_session) expect(_session).toBe(session);
      return query;
    },
    lean: () => query,
    exec: async () => read(),
    then: (resolve: any, reject: any) =>
      Promise.resolve(read()).then(resolve, reject),
  };
  return query;
}
class UserModel {
  _id = new Types.ObjectId();
  [key: string]: any;
  constructor(data: Row) {
    Object.assign(this, data);
  }
  async save(options: Row) {
    expect(options.session).toBe(session);
    trace.userSave(options);
    if (failOwner) throw new Error('owner write failed');
    users.push({ ...this, id: this._id.toString() });
    return this;
  }
  static findById(id: string) {
    return userQuery(() => users.find((row) => same(row._id, id)) ?? null);
  }
  static findOne(filter: Row) {
    return userQuery(() => users.find((row) => matches(row, filter)) ?? null);
  }
  static async findOneAndUpdate(filter: Row, update: Row, options: Row) {
    trace.userUpdate(options);
    expect(options.session).toBe(session);
    if (failOwner) throw new Error('owner write failed');
    const row = users.find((item) => matches(item, filter));
    if (!row) return null;
    Object.assign(row, update.$set);
    for (const [key, value] of Object.entries(update.$inc ?? {}))
      row[key] = (row[key] ?? 0) + Number(value);
    for (const key of Object.keys(update.$unset ?? {})) delete row[key];
    return row;
  }
  static async updateOne(filter: Row, update: Row) {
    const row = users.find((item) => matches(item, filter));
    if (row) Object.assign(row, update.$set);
    return { matchedCount: row ? 1 : 0 };
  }
}
const connection = {
  collection: (name: string) => ({
    findOne: async (filter: Row, options: Row) => {
      expect(['airlines', 'hotels']).toContain(name);
      expect(options.session).toBe(session);
      return same(filter._id, providerId)
        ? { _id: new Types.ObjectId(providerId) }
        : null;
    },
  }),
  model: (name: string) => {
    expect(name).toBe(User.name);
    return UserModel;
  },
  startSession: async () => {
    session = {
      inTransaction: jest.fn(() => true),
      endSession: jest.fn(async () => undefined),
      withTransaction: jest.fn(async (callback: () => Promise<unknown>) => {
        const beforeUsers = users.map((row) => ({ ...row }));
        const beforeLogs = [...logs];
        try {
          return await callback();
        } catch (error) {
          users = beforeUsers;
          logs = beforeLogs;
          throw error;
        }
      }),
    };
    return session;
  },
};
const auditModel = {
  create: async (input: Row | Row[], options?: Row) => {
    trace.auditCreate(input, options);
    if (failAudit) throw new Error('audit write failed');
    const entries = (Array.isArray(input) ? input : [input]).map((entry) => ({
      ...entry,
      _id: new Types.ObjectId(),
      createdAt: new Date(),
    }));
    logs.push(...entries);
    return Array.isArray(input) ? entries : entries[0];
  },
  find: (filter: Row) => {
    trace.find(filter);
    let offset = 0,
      limit = 10;
    const query = {
      select: (value: Row) => {
        trace.select(value);
        return query;
      },
      sort: (value: Row) => {
        trace.sort(value);
        return query;
      },
      skip: (value: number) => {
        offset = value;
        return query;
      },
      limit: (value: number) => {
        limit = value;
        trace.limit(value);
        return query;
      },
      lean: () => query,
      exec: async () =>
        logs
          .filter((row) => matches(row, filter))
          .sort(
            (a, b) =>
              b.createdAt.getTime() - a.createdAt.getTime() ||
              b._id.toString().localeCompare(a._id.toString()),
          )
          .slice(offset, offset + limit),
    };
    return query;
  },
  countDocuments: (filter: Row) => {
    trace.count(filter);
    return {
      exec: async () => logs.filter((row) => matches(row, filter)).length,
    };
  },
};
@Module({
  providers: [
    UsersService,
    { provide: getModelToken(User.name), useValue: UserModel },
    { provide: getModelToken(Airline.name), useValue: {} },
    { provide: getConnectionToken(), useValue: connection },
  ],
  exports: [UsersService, getConnectionToken()],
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
    JwtModule.register({ secret: 'gen07-offline-test-key-only' }),
  ],
  providers: [JwtAuthGuard, RolesGuard],
  exports: [JwtModule, JwtAuthGuard, RolesGuard],
})
class OfflineAuthModule {}

function fixture() {
  return Array.from({ length: 24 }, (_, i) => ({
    _id: new Types.ObjectId(i.toString(16).padStart(24, '0')),
    ...(i % 2 === 0
      ? {
          actorId: new Types.ObjectId(actorId),
          targetId: new Types.ObjectId(targetId),
          action: AuditAction.SUSPEND,
          targetType: AuditTargetType.MODERATOR,
        }
      : {
          performedBy: actorId,
          targetUserId: targetId,
          action: 'USER_SUSPENDED',
        }),
    createdAt: new Date('2026-11-12T10:00:00Z'),
    details: {
      assignedProviderId: providerId,
      temporaryPassword: 'historical-secret',
      nested: { token: 'historical-secret' },
    },
    ipAddress: '127.0.0.1',
    password: 'historical-secret',
  }));
}

describe('GEN-07 production admin HTTP flow (offline infrastructure)', () => {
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
      .overrideProvider(getModelToken(AuditLog.name))
      .useValue(auditModel)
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
    failAudit = false;
    failOwner = false;
    users = [
      {
        _id: new Types.ObjectId(actorId),
        id: actorId,
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
        tokenVersion: 3,
        mustChangePassword: false,
        lastActivityAt: new Date(),
      },
      {
        _id: new Types.ObjectId(targetId),
        id: targetId,
        role: UserRole.TRAVELER,
        status: UserStatus.ACTIVE,
        tokenVersion: 0,
        passwordHash: 'old-password-hash',
      },
    ];
    logs = [];
  });
  function cookie(payload: Row = {}) {
    return `access_token=${jwt.sign({ sub: actorId, tokenVersion: 3, ...payload }, { expiresIn: '5m' })}`;
  }
  function get(query: Row = {}) {
    return request(app.getHttpServer())
      .get('/api/admin/audit-logs')
      .set('Cookie', cookie())
      .query(query);
  }
  function mutate(operation: string, body: Row = {}) {
    const client = request(app.getHttpServer());
    return (
      operation === 'create'
        ? client.post('/api/admin/moderators')
        : client.patch(`/api/admin/users/${targetId}/${operation}`)
    )
      .set('Cookie', cookie())
      .send(body);
  }
  const moderatorBody = {
    firstName: 'New',
    lastName: 'Moderator',
    email: 'moderator@example.test',
    role: UserRole.AIRLINE_MODERATOR,
    assignedProviderId: providerId,
    temporaryPassword: 'Temp12345',
  };

  it('lists mixed historical/canonical records with fixed pagination, safe metadata and stable ordering', async () => {
    logs = fixture();
    const first = await get({ limit: 10 }).expect(200);
    const second = await get({ page: 2 }).expect(200);
    const last = await get({ page: 3 }).expect(200);
    const missing = await get({ page: 4 }).expect(200);
    expect(first.body.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 24,
      totalPages: 3,
    });
    expect(first.body.data.map((row: Row) => row._id)).toEqual(
      logs
        .slice(14)
        .reverse()
        .map((row) => row._id.toString()),
    );
    expect(
      new Set(
        [...first.body.data, ...second.body.data, ...last.body.data].map(
          (row: Row) => row._id,
        ),
      ).size,
    ).toBe(24);
    expect(last.body.data).toHaveLength(4);
    expect(missing.body.data).toEqual([]);
    expect(
      first.body.data.every(
        (row: Row) => row.canonicalAction === AuditAction.SUSPEND,
      ),
    ).toBe(true);
    expect(
      first.body.data.some((row: Row) => row.action === 'USER_SUSPENDED'),
    ).toBe(true);
    expect(first.body.data[0].details).toEqual({
      assignedProviderId: providerId,
    });
    expect(JSON.stringify(first.body)).not.toContain('historical-secret');
    expect(trace.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(trace.limit).toHaveBeenCalledWith(10);
    expect(Object.values(trace.select.mock.calls[0][0])).toEqual(
      expect.arrayContaining([1]),
    );
    expect(trace.select.mock.calls[0][0]).not.toHaveProperty('password');
  });

  it('filters canonical action/actor/target/date across historical formats', async () => {
    logs = fixture();
    const response = await get({
      actorId: actorId.toUpperCase(),
      targetId,
      action: 'suspend',
      from: '2026-11-12T10:00:00Z',
      to: '2026-11-12T10:00:00Z',
    }).expect(200);
    expect(response.body.pagination.total).toBe(24);
    expect(trace.count).toHaveBeenCalledWith(trace.find.mock.calls[0][0]);
    expect(
      (await get({ targetType: 'user' }).expect(200)).body.pagination.total,
    ).toBe(12);
    expect(
      (await get({ targetType: 'moderator' }).expect(200)).body.pagination
        .total,
    ).toBe(12);
    expect(
      (await get({ action: 'delete' }).expect(200)).body.pagination.total,
    ).toBe(0);
    expect(
      (await get({ from: '2026-11-13T00:00:00Z' }).expect(200)).body.data,
    ).toEqual([]);
  });

  it('maps historical moderator creation and respects canonical fields over contradictory aliases', async () => {
    const base = fixture()[1];
    logs = [
      { ...base, action: 'MODERATOR_CREATED' },
      {
        ...base,
        _id: new Types.ObjectId(),
        actorId: new Types.ObjectId(providerId),
        targetId: new Types.ObjectId(providerId),
        targetType: AuditTargetType.HOTEL,
      },
    ];
    const response = await get({
      targetType: 'moderator',
      action: 'create',
    }).expect(200);
    expect(response.body.pagination.total).toBe(1);
    expect(response.body.data[0]).toMatchObject({
      action: 'MODERATOR_CREATED',
      canonicalAction: 'create',
      targetType: 'moderator',
    });
    expect((await get({ actorId }).expect(200)).body.pagination.total).toBe(1);
    expect((await get({ targetId }).expect(200)).body.pagination.total).toBe(1);
    expect(
      (await get({ targetType: 'user' }).expect(200)).body.pagination.total,
    ).toBe(0);
  });

  it.each([
    { page: '0' },
    { page: '-1' },
    { page: '1.5' },
    { page: '' },
    { page: '1e2' },
    { page: '9007199254740991' },
    { page: ['1', '2'] },
    { limit: 100 },
    { limit: '' },
    { limit: ['10', '10'] },
    { actorId: 'invalid' },
    { targetId: 'invalid' },
    { action: 'USER_SUSPENDED' },
    { action: ['suspend', 'delete'] },
    { targetType: 'flight' },
    { from: '2026-02-30T00:00:00Z' },
    { from: '2026-11-12' },
    { from: '2026-11-12T10:00:00' },
    { from: '2026-11-13T00:00:00Z', to: '2026-11-12T00:00:00Z' },
    { sort: 'password' },
    { 'actorId[$ne]': 'x' },
    { $where: 'bad' },
  ])('rejects unsafe audit query before listing: %p', async (query) => {
    await get(query).expect(400);
    expect(trace.find).not.toHaveBeenCalled();
    expect(trace.count).not.toHaveBeenCalled();
  });

  it('requires authentication and rejects invalid/revoked/expired sessions', async () => {
    await request(app.getHttpServer()).get('/api/admin/audit-logs').expect(401);
    await request(app.getHttpServer())
      .get('/api/admin/audit-logs')
      .set('Cookie', 'access_token=bad')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/admin/audit-logs')
      .set('Cookie', cookie({ tokenVersion: 2 }))
      .expect(401);
    const expired = jwt.sign(
      { sub: actorId, tokenVersion: 3 },
      { expiresIn: -1 },
    );
    await request(app.getHttpServer())
      .get('/api/admin/audit-logs')
      .set('Cookie', `access_token=${expired}`)
      .expect(401);
    expect(trace.find).not.toHaveBeenCalled();
  });
  it.each(Object.values(UserRole).filter((role) => role !== UserRole.ADMIN))(
    'rejects authenticated role %s',
    async (role) => {
      users[0].role = role;
      await get().expect(403);
      await mutate('suspend').expect(403);
      expect(trace.find).not.toHaveBeenCalled();
      expect(trace.auditCreate).not.toHaveBeenCalled();
    },
  );
  it.each([UserStatus.SUSPENDED, UserStatus.DELETED])(
    'rejects inactive administrator %s',
    async (status) => {
      users[0].status = status;
      await get().expect(401);
      expect(trace.find).not.toHaveBeenCalled();
    },
  );
  it('preserves mandatory password-change and inactivity restrictions', async () => {
    users[0].mustChangePassword = true;
    await get().expect(403);
    users[0].mustChangePassword = false;
    users[0].lastActivityAt = new Date(0);
    await get().expect(401);
    expect(trace.find).not.toHaveBeenCalled();
  });

  it.each(['suspend', 'reactivate', 'reset-password', 'create'])(
    'records successful %s in the owner mutation transaction',
    async (operation) => {
      if (operation === 'reactivate') users[1].status = UserStatus.SUSPENDED;
      const response = await mutate(
        operation,
        operation === 'create' ? moderatorBody : {},
      ).expect(operation === 'create' ? 201 : 200);
      expect(logs).toHaveLength(1);
      const entry = logs[0];
      expect(entry.actorId.toString()).toBe(actorId);
      expect(entry.targetId.toString()).toBe(
        operation === 'create' ? response.body.moderator.id : targetId,
      );
      expect(entry.action).toBe(
        {
          suspend: 'suspend',
          reactivate: 'reactivate',
          'reset-password': 'reset_password',
          create: 'create',
        }[operation],
      );
      expect(entry.targetType).toBe(
        operation === 'create' ? 'moderator' : 'user',
      );
      expect(entry.createdAt).toBeInstanceOf(Date);
      expect(trace.auditCreate.mock.calls[0][1]).toEqual({ session });
      expect(session.endSession).toHaveBeenCalledTimes(1);
      const listing = await get().expect(200);
      expect(listing.body.pagination.total).toBe(1);
      expect(JSON.stringify(logs)).not.toContain('Temp12345');
      if (response.body.temporaryPassword) {
        expect(JSON.stringify(logs)).not.toContain(
          response.body.temporaryPassword,
        );
        expect(JSON.stringify(listing.body)).not.toContain(
          response.body.temporaryPassword,
        );
      }
    },
  );

  it.each([
    UserRole.MODERATOR,
    UserRole.HOTEL_MODERATOR,
    UserRole.AIRLINE_MODERATOR,
  ])('classifies %s account suspension as a moderator target', async (role) => {
    users[1].role = role;
    await mutate('suspend').expect(200);
    expect(logs[0].targetType).toBe(AuditTargetType.MODERATOR);
    expect(trace.roleRead).toHaveBeenCalledWith({ role: 1 });
  });

  it.each(['suspend', 'reactivate', 'reset-password', 'create'])(
    'rolls back %s and returns failure when audit insertion fails',
    async (operation) => {
      if (operation === 'reactivate') users[1].status = UserStatus.SUSPENDED;
      const before = { ...users[1] };
      failAudit = true;
      await mutate(
        operation,
        operation === 'create' ? moderatorBody : {},
      ).expect(500);
      expect(users).toHaveLength(2);
      expect(users[1]).toEqual(before);
      expect(logs).toEqual([]);
      expect(session.endSession).toHaveBeenCalledTimes(1);
    },
  );
  it.each(['suspend', 'reactivate', 'reset-password', 'create'])(
    'does not audit failed owner mutation %s',
    async (operation) => {
      if (operation === 'reactivate') users[1].status = UserStatus.SUSPENDED;
      failOwner = true;
      await mutate(
        operation,
        operation === 'create' ? moderatorBody : {},
      ).expect(500);
      expect(trace.auditCreate).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
      expect(session.endSession).toHaveBeenCalledTimes(1);
    },
  );
  it('does not audit rejected repeated status changes or read-only routes', async () => {
    users[1].status = UserStatus.SUSPENDED;
    await mutate('suspend').expect(409);
    await get().expect(200);
    expect(trace.auditCreate).not.toHaveBeenCalled();
  });
  it('rejects client-provided audit identity on a mutation', async () => {
    await mutate('create', {
      ...moderatorBody,
      performedBy: providerId,
    }).expect(400);
    expect(trace.auditCreate).not.toHaveBeenCalled();
  });

  it('documents the existing guarded endpoint, filters and compatibility response', () => {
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
    const operation = document.paths['/api/admin/audit-logs'].get!;
    expect(operation.security).toContainEqual({ access_token: [] });
    expect(operation.responses).toHaveProperty('200');
    expect(operation.responses).toHaveProperty('400');
    expect(operation.responses).toHaveProperty('401');
    expect(operation.responses).toHaveProperty('403');
    expect(operation.parameters).toEqual(
      expect.arrayContaining(
        [
          'actorId',
          'targetId',
          'action',
          'targetType',
          'from',
          'to',
          'page',
          'limit',
        ].map((name) => expect.objectContaining({ name })),
      ),
    );
    expect(
      document.components?.schemas?.AdministrativeAuditLogItemDto,
    ).toMatchObject({
      properties: {
        canonicalAction: expect.anything(),
        targetType: expect.anything(),
        details: expect.anything(),
      },
    });
    expect(document.paths['/api/audit-logs']).toBeUndefined();
  });
});
