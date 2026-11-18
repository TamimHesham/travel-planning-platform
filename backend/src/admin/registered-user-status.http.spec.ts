import { isolateAdminPersistence } from '../../test/admin-offline-persistence';
import { BlogModule } from '../blog/blog.module';
import { ReportsService } from '../blog/reports.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { NotificationsService } from '../notifications/notifications.service';
import { AirlinesModule } from '../airlines/airlines.module';
import { AirlinesService } from '../airlines/airlines.service';
import {
  INestApplication,
  Module,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Types } from 'mongoose';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AdminModule } from './admin.module';
import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuditLog } from '../audit-logs/schemas/audit-log.schema';
import { AuditAction, AuditTargetType } from '../audit-logs/dto/audit-log.dto';

const actorId = '507f1f77bcf86cd799439011';
const targetId = '507f1f77bcf86cd799439012';
const providerId = '507f1f77bcf86cd799439013';
type Row = Record<string, any>;
let users: Row[] = [];
let logs: Row[] = [];
let failAudit = false;
let failOwner = false;
let rejectUpdate = false;
let session: Row;
const trace = {
  auditCreate: jest.fn(),
  userUpdate: jest.fn(),
  startSession: jest.fn(),
  userSave: jest.fn(),
  roleRead: jest.fn(),
  find: jest.fn(),
  count: jest.fn(),
  select: jest.fn(),
  sort: jest.fn(),
  limit: jest.fn(),
};
function same(a: any, b: any): boolean {
  if (
    /^[a-fA-F0-9]{24}$/.test(String(a)) &&
    /^[a-fA-F0-9]{24}$/.test(String(b))
  )
    return String(a).toLowerCase() === String(b).toLowerCase();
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
    trace.userUpdate(filter, update, options);
    expect(options.session).toBe(session);
    if (failOwner) throw new Error('owner write failed');
    if (rejectUpdate) return null;
    const row = users.find((item) => matches(item, filter));
    if (!row) return null;
    Object.assign(row, update.$set);
    for (const [key, value] of Object.entries(update.$inc ?? {}))
      row[key] = (row[key] ?? 0) + Number(value);
    for (const key of Object.keys(update.$unset ?? {})) delete row[key];
    return row;
  }
  static async findByIdAndUpdate(id: string, update: Row) {
    const row = users.find((item) => same(item._id, id));
    if (row) Object.assign(row, update.$set);
    return row;
  }
  static async updateOne(filter: Row, update: Row) {
    const row = users.find((item) => matches(item, filter));
    if (row) Object.assign(row, update.$set);
    return { matchedCount: row ? 1 : 0 };
  }
}
const connection = {
  model: (name: string) => {
    expect(name).toBe(User.name);
    return UserModel;
  },
  startSession: async () => {
    trace.startSession();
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
    JwtModule.register({ secret: 'acc16-offline-test-key-only' }),
  ],
  providers: [JwtAuthGuard, RolesGuard],
  exports: [JwtModule, JwtAuthGuard, RolesGuard],
})
class OfflineAuthModule {}

import { AuthService } from '../auth/auth.service';
import * as bcrypt from 'bcrypt';

// Immutable sentinels plus the model-name assertion above catch accidental
// Task 8 access to booking/content persistence. Live preservation still needs
// separate verification; this suite never connects to those owner collections.
const bookings = Object.freeze([
  Object.freeze({
    reference: 'CONFIRMED-BOOKING',
    userId: targetId,
    status: 'confirmed',
  }),
]);
const content = Object.freeze([
  Object.freeze({ id: 'visible-post', authorId: targetId, isHidden: false }),
]);

describe('ACC-16 guarded HTTP and owner persistence integration (offline)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let auth: AuthService;
  let passwordHash: string;
  beforeAll(async () => {
    passwordHash = await bcrypt.hash('ValidPassword123', 4);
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
    auth = new AuthService(module.get(UsersService), jwt);
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    failAudit = false;
    failOwner = false;
    rejectUpdate = false;
    logs = [];
    users = [
      {
        _id: new Types.ObjectId(actorId),
        id: actorId,
        email: 'admin@example.test',
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
        tokenVersion: 3,
        mustChangePassword: false,
        lastActivityAt: new Date(),
      },
      {
        _id: new Types.ObjectId(targetId),
        id: targetId,
        firstName: 'Registered',
        lastName: 'Traveler',
        email: 'traveler@example.test',
        role: UserRole.TRAVELER,
        status: UserStatus.ACTIVE,
        tokenVersion: 1,
        passwordHash,
        refreshTokenHash: 'old-refresh',
        refreshTokenExpiresAt: new Date(Date.now() + 100000),
        lastActivityAt: new Date(),
        passwordResetTokenHash: 'old-reset',
        passwordResetExpiresAt: new Date(Date.now() + 100000),
        failedLoginAttempts: 2,
        lockedUntil: null,
      },
    ];
  });
  function cookie(id = actorId, tokenVersion = 3) {
    return `access_token=${jwt.sign({ sub: id, tokenVersion }, { expiresIn: '5m' })}`;
  }
  function mutate(
    operation: 'suspend' | 'reactivate',
    id = targetId,
    body: Row = {},
  ) {
    return request(app.getHttpServer())
      .patch(`/api/admin/users/${id}/${operation}`)
      .set('Cookie', cookie())
      .send(body);
  }
  function protectedRequest(authCookie: string) {
    return request(app.getHttpServer())
      .get('/api/admin/test')
      .set('Cookie', authCookie);
  }

  it('suspends a traveler through owner persistence and records exactly one atomic user audit', async () => {
    const response = await mutate('suspend').expect(200);
    expect(response.body).toEqual({
      message: 'User account suspended successfully',
      userId: targetId,
      status: 'suspended',
    });
    expect(users[1].status).toBe(UserStatus.SUSPENDED);
    expect(users[1].tokenVersion).toBe(2);
    for (const key of [
      'refreshTokenHash',
      'refreshTokenExpiresAt',
      'lastActivityAt',
      'passwordResetTokenHash',
      'passwordResetExpiresAt',
    ])
      expect(users[1]).not.toHaveProperty(key);
    expect(users[1].passwordHash).toBe(passwordHash);
    expect(trace.userUpdate).toHaveBeenCalledTimes(1);
    expect(trace.userUpdate.mock.calls[0][0]).toMatchObject({
      _id: targetId,
      role: { $ne: UserRole.ADMIN },
      status: UserStatus.ACTIVE,
    });
    expect(trace.userUpdate.mock.calls[0][2]).toMatchObject({ session });
    expect(trace.auditCreate).toHaveBeenCalledTimes(1);
    expect(trace.auditCreate.mock.calls[0][1]).toEqual({ session });
    expect(logs[0]).toMatchObject({
      action: AuditAction.SUSPEND,
      targetType: AuditTargetType.USER,
    });
    expect(logs[0].actorId.toString()).toBe(actorId);
    expect(logs[0].targetId.toString()).toBe(targetId);
    expect(logs[0].createdAt).toBeInstanceOf(Date);
    expect(session.endSession).toHaveBeenCalledTimes(1);
    expect(Object.keys(response.body).sort()).toEqual([
      'message',
      'status',
      'userId',
    ]);
    expect(JSON.stringify(logs)).not.toContain(passwordHash);
  });

  it('reactivates a suspended traveler, clears lockout through the owner and requires fresh login', async () => {
    users[1].status = UserStatus.SUSPENDED;
    users[1].failedLoginAttempts = 5;
    users[1].lockedUntil = new Date(Date.now() + 60000);
    const oldCookie = cookie(targetId, 1);
    const response = await mutate('reactivate').expect(200);
    expect(response.body).toEqual({
      message: 'User account reactivated successfully',
      userId: targetId,
      status: 'active',
    });
    expect(users[1]).toMatchObject({
      status: UserStatus.ACTIVE,
      tokenVersion: 2,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    expect(logs[0]).toMatchObject({
      action: AuditAction.REACTIVATE,
      targetType: AuditTargetType.USER,
    });
    await protectedRequest(oldCookie).expect(401);
    const login = await auth.login({
      email: 'traveler@example.test',
      password: 'ValidPassword123',
    });
    expect(login.user.status).toBe(UserStatus.ACTIVE);
    await protectedRequest(`access_token=${login.accessToken}`).expect(403); // Authenticated traveler, never admin.
  });

  it('uses Member 1 login/session restrictions while suspended', async () => {
    const oldCookie = cookie(targetId, 1);
    await mutate('suspend').expect(200);
    await expect(
      auth.login({
        email: 'traveler@example.test',
        password: 'ValidPassword123',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await protectedRequest(oldCookie).expect(401);
  });

  it('preserves bookings and visible content through suspend/reactivate and does not import their modules', async () => {
    const beforeBookings = JSON.stringify(bookings),
      beforeContent = JSON.stringify(content);
    await mutate('suspend').expect(200);
    await mutate('reactivate').expect(200);
    expect(JSON.stringify(bookings)).toBe(beforeBookings);
    expect(JSON.stringify(content)).toBe(beforeContent);
    expect(bookings[0].status).toBe('confirmed');
    expect(content[0].isHidden).toBe(false);
    expect(trace.userUpdate).toHaveBeenCalledTimes(2);
    for (const [, update] of trace.userUpdate.mock.calls)
      expect(Object.keys(update.$set)).not.toEqual(
        expect.arrayContaining(['isHidden', 'bookingStatus']),
      );
    expect(logs.map((log) => log.action)).toEqual(['suspend', 'reactivate']);
  });

  it.each(['suspend', 'reactivate'] as const)(
    'requires authentication for %s',
    async (operation) => {
      await request(app.getHttpServer())
        .patch(`/api/admin/users/${targetId}/${operation}`)
        .expect(401);
      expect(trace.startSession).not.toHaveBeenCalled();
      expect(trace.userUpdate).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
    },
  );
  it.each(Object.values(UserRole).filter((role) => role !== UserRole.ADMIN))(
    'rejects %s actors for both status operations',
    async (role) => {
      users[0].role = role;
      await mutate('suspend').expect(403);
      await mutate('reactivate').expect(403);
      expect(trace.startSession).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
    },
  );
  it.each([UserStatus.SUSPENDED, UserStatus.DELETED])(
    'rejects administrator status %s',
    async (status) => {
      users[0].status = status;
      await mutate('suspend').expect(401);
      await mutate('reactivate').expect(401);
      expect(trace.startSession).not.toHaveBeenCalled();
    },
  );
  it('preserves revoked-session, forced-password-change and inactivity guard behavior', async () => {
    users[0].tokenVersion = 4;
    await mutate('suspend').expect(401);
    users[0].tokenVersion = 3;
    users[0].mustChangePassword = true;
    await mutate('suspend').expect(403);
    users[0].mustChangePassword = false;
    users[0].lastActivityAt = new Date(0);
    await mutate('suspend').expect(401);
    expect(trace.startSession).not.toHaveBeenCalled();
  });

  it.each(['bad-id', '123', 'g'.repeat(24), '507f1f77bcf86cd7994390120'])(
    'rejects invalid path identifier %s before opening transactions',
    async (id) => {
      await mutate('suspend', id).expect(400);
      await mutate('reactivate', id).expect(400);
      expect(trace.startSession).not.toHaveBeenCalled();
      expect(trace.userUpdate).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
    },
  );
  it('accepts a valid uppercase ObjectId without changing the response contract', async () => {
    await mutate('suspend', targetId.toUpperCase()).expect(200);
    expect(logs[0].targetId.toString()).toBe(targetId);
  });
  it.each(['suspend', 'reactivate'] as const)(
    'rejects a nonexistent %s target',
    async (operation) => {
      await mutate(operation, providerId).expect(404);
      expect(trace.userUpdate).not.toHaveBeenCalled();
      expect(trace.auditCreate).not.toHaveBeenCalled();
      expect(session.endSession).toHaveBeenCalledTimes(1);
    },
  );
  it.each(['suspend', 'reactivate'] as const)(
    'forbids administrator/self targets for %s',
    async (operation) => {
      await mutate(operation, actorId).expect(403);
      expect(trace.userUpdate).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
    },
  );
  it.each(['suspend', 'reactivate'] as const)(
    'forbids unknown target roles for %s',
    async (operation) => {
      users[1].role = 'unrecognized-role';
      await mutate(operation).expect(403);
      expect(trace.userUpdate).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
    },
  );
  it.each([
    UserRole.MODERATOR,
    UserRole.HOTEL_MODERATOR,
    UserRole.AIRLINE_MODERATOR,
  ])(
    'preserves existing %s moderator handling and audit classification',
    async (role) => {
      users[1].role = role;
      await mutate('suspend').expect(200);
      await mutate('reactivate').expect(200);
      expect(users[1].status).toBe(UserStatus.ACTIVE);
      expect(logs.map((log) => log.targetType)).toEqual([
        'moderator',
        'moderator',
      ]);
      expect(logs.map((log) => log.action)).toEqual(['suspend', 'reactivate']);
    },
  );
  it.each(['suspend', 'reactivate'] as const)(
    'rejects deleted traveler targets for %s',
    async (operation) => {
      users[1].status = UserStatus.DELETED;
      await mutate(operation).expect(409);
      expect(users[1].status).toBe(UserStatus.DELETED);
      expect(trace.userUpdate).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
    },
  );
  it('rejects repeated traveler transitions with 409 and no extra audit', async () => {
    await mutate('suspend').expect(200);
    await mutate('suspend').expect(409);
    await mutate('reactivate').expect(200);
    await mutate('reactivate').expect(409);
    expect(trace.userUpdate).toHaveBeenCalledTimes(2);
    expect(logs).toHaveLength(2);
  });
  it('does not revive a suspended administrator target', async () => {
    users[1].role = UserRole.ADMIN;
    users[1].status = UserStatus.SUSPENDED;
    await mutate('reactivate').expect(403);
    expect(users[1].status).toBe(UserStatus.SUSPENDED);
    expect(logs).toEqual([]);
  });
  it('ignores body-provided actor/status/target and uses the authenticated principal and route', async () => {
    await mutate('suspend', targetId, {
      actorId: providerId,
      targetId: actorId,
      status: 'deleted',
    }).expect(200);
    expect(users[0].status).toBe(UserStatus.ACTIVE);
    expect(users[1].status).toBe(UserStatus.SUSPENDED);
    expect(logs[0].actorId.toString()).toBe(actorId);
    expect(logs[0].targetId.toString()).toBe(targetId);
  });

  it.each(['suspend', 'reactivate'] as const)(
    'propagates failed owner %s without a success audit',
    async (operation) => {
      if (operation === 'reactivate') users[1].status = UserStatus.SUSPENDED;
      const before = { ...users[1] };
      failOwner = true;
      await mutate(operation).expect(500);
      expect(users[1]).toEqual(before);
      expect(trace.auditCreate).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
      expect(session.endSession).toHaveBeenCalledTimes(1);
    },
  );
  it.each(['suspend', 'reactivate'] as const)(
    'rolls back owner %s when audit insertion fails',
    async (operation) => {
      if (operation === 'reactivate') users[1].status = UserStatus.SUSPENDED;
      const before = { ...users[1] };
      failAudit = true;
      await mutate(operation).expect(500);
      expect(users[1]).toEqual(before);
      expect(trace.userUpdate).toHaveBeenCalledTimes(1);
      expect(logs).toEqual([]);
      expect(session.endSession).toHaveBeenCalledTimes(1);
    },
  );
  it.each(['suspend', 'reactivate'] as const)(
    'preserves owner conditional-update failure for %s',
    async (operation) => {
      if (operation === 'reactivate') users[1].status = UserStatus.SUSPENDED;
      const before = { ...users[1] };
      rejectUpdate = true;
      await mutate(operation).expect(400);
      expect(users[1]).toEqual(before);
      expect(logs).toEqual([]);
    },
  );

  it('documents the actual shared routes, target eligibility, errors and existing owner response', () => {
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
    for (const action of ['suspend', 'reactivate']) {
      const operation =
        document.paths[`/api/admin/users/{id}/${action}`].patch!;
      expect(operation.security).toContainEqual({ access_token: [] });
      for (const code of ['200', '400', '401', '403', '404', '409'])
        expect(operation.responses).toHaveProperty(code);
      expect(operation.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'id', in: 'path', required: true }),
        ]),
      );
    }
    expect(
      document.components?.schemas?.RegisteredUserStatusResponseDto,
    ).toMatchObject({
      properties: {
        message: expect.anything(),
        userId: expect.anything(),
        status: expect.anything(),
      },
    });
    expect(
      document.paths['/api/admin/accounts/{id}/suspend']?.patch,
    ).toBeDefined();
  });
});
