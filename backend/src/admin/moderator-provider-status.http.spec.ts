import { AccountLifecycleService } from '../users/account-lifecycle.service';
import { isolateAdminPersistence } from '../../test/admin-offline-persistence';
import { BlogModule } from '../blog/blog.module';
import { ReportsService } from '../blog/reports.service';
import { Notification } from '../notifications/schemas/notification.schema';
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
let committed = false;
let failNotification = false;
let notificationRows: Row[] = [];
const notificationModel = {
  create: jest.fn(async (row: Row, options: Row) => {
    expect(options.session).toBe(session);
    expect(committed).toBe(false);
    expect(session.endSession).not.toHaveBeenCalled();
    if (failNotification)
      throw new Error('private notification infrastructure detail');
    notificationRows.push(row);
    return row;
  }),
};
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
  collection: (name: string) => {
    expect(name).toBe('notifications');
    return {
      insertOne: (row: Row, options: Row) =>
        notificationModel.create(row, options),
    };
  },
  model: (name: string) => {
    expect(name).toBe(User.name);
    return UserModel;
  },
  startSession: async () => {
    committed = false;
    trace.startSession();
    session = {
      inTransaction: jest.fn(() => true),
      endSession: jest.fn(async () => undefined),
      withTransaction: jest.fn(async (callback: () => Promise<unknown>) => {
        const beforeUsers = users.map((row) => ({ ...row }));
        const beforeLogs = [...logs];
        const beforeNotifications = [...notificationRows];
        try {
          const result = await callback();
          committed = true;
          return result;
        } catch (error) {
          users = beforeUsers;
          logs = beforeLogs;
          notificationRows = beforeNotifications;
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
    NotificationsService,
    { provide: getModelToken(Notification.name), useValue: notificationModel },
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

describe('ACC-15 guarded HTTP with real owner services and offline persistence', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let auth: AuthService;
  let passwordHash: string;
  beforeAll(async () => {
    passwordHash = await bcrypt.hash('ValidPassword123', 4);
    const module = await isolateAdminPersistence(
      Test.createTestingModule({ imports: [AdminModule] }),
      new AccountLifecycleService(connection as never),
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
    committed = false;
    failNotification = false;
    notificationRows = [];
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
        role: UserRole.AIRLINE_MODERATOR,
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

  it.each([
    UserRole.MODERATOR,
    UserRole.AIRLINE_MODERATOR,
    UserRole.HOTEL_MODERATOR,
  ])(
    'integrates %s separately from providers with one audit per transition',
    async (role) => {
      users[1].role = role;
      for (const operation of ['suspend', 'reactivate'] as const) {
        const response = await mutate(operation).expect(200);
        expect(response.body).not.toHaveProperty('notification');
        expect(response.body.userId).toBe(targetId);
        expect(logs.at(-1)).toMatchObject({
          targetType: AuditTargetType.MODERATOR,
          action: operation,
        });
        expect(trace.auditCreate.mock.calls.at(-1)![1]).toEqual({ session });
      }
      expect(logs).toHaveLength(2);
      expect(notificationRows).toHaveLength(2);
      expect(notificationRows[0].type).toBe('ACCOUNT_SUSPENSION');
      expect(notificationRows[1].type).toBe('GENERAL');
      expect(notificationRows[0].userId.toString()).toBe(targetId);
      expect(notificationRows[0].metadata).toEqual({});
      expect(
        JSON.stringify(logs) + JSON.stringify(notificationRows),
      ).not.toContain(passwordHash);
      expect(users[1].tokenVersion).toBe(3);
    },
  );
  it('uses owner login restrictions and rejects old tokens', async () => {
    const old = cookie(targetId, 1);
    await mutate('suspend').expect(200);
    await expect(
      auth.login({
        email: 'traveler@example.test',
        password: 'ValidPassword123',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await protectedRequest(old).expect(401);
    await mutate('reactivate').expect(200);
    await protectedRequest(old).expect(401);
    expect(
      (
        await auth.login({
          email: 'traveler@example.test',
          password: 'ValidPassword123',
        })
      ).user.status,
    ).toBe('active');
  });
  it.each(['suspend', 'reactivate'] as const)(
    'rejects unauthenticated %s',
    async (operation) => {
      await request(app.getHttpServer())
        .patch(`/api/admin/users/${targetId}/${operation}`)
        .expect(401);
      expect(trace.startSession).not.toHaveBeenCalled();
    },
  );
  it.each(Object.values(UserRole).filter((role) => role !== UserRole.ADMIN))(
    'rejects %s as actor',
    async (role) => {
      users[0].role = role;
      await mutate('suspend').expect(403);
      await mutate('reactivate').expect(403);
      expect(trace.startSession).not.toHaveBeenCalled();
    },
  );
  it.each(['suspend', 'reactivate'] as const)(
    'rejects deleted and repeated %s transitions',
    async (operation) => {
      users[1].status = UserStatus.DELETED;
      await mutate(operation).expect(409);
      users[1].status =
        operation === 'suspend' ? UserStatus.SUSPENDED : UserStatus.ACTIVE;
      await mutate(operation).expect(409);
      expect(trace.userUpdate).not.toHaveBeenCalled();
      expect(notificationRows).toEqual([]);
      expect(logs).toEqual([]);
    },
  );
  it('keeps traveler responses unchanged and persists its account notification', async () => {
    users[1].role = UserRole.TRAVELER;
    const response = await mutate('suspend').expect(200);
    expect(response.body).not.toHaveProperty('notification');
    expect(notificationRows).toHaveLength(1);
    expect(notificationRows[0].type).toBe('ACCOUNT_SUSPENSION');
    expect(logs[0].targetType).toBe(AuditTargetType.USER);
  });
  it('validates target IDs and roles without provider writes', async () => {
    await mutate('suspend', 'bad').expect(400);
    expect(trace.startSession).not.toHaveBeenCalled();
    await mutate('suspend', actorId).expect(403);
    users[1].role = 'unknown';
    await mutate('suspend').expect(403);
    await mutate('suspend', providerId).expect(404);
    expect(trace.userUpdate).not.toHaveBeenCalled();
    expect(notificationRows).toEqual([]);
  });
  it.each(['suspend', 'reactivate'] as const)(
    'rolls back %s and never notifies on audit failure',
    async (operation) => {
      if (operation === 'reactivate') users[1].status = UserStatus.SUSPENDED;
      const before = { ...users[1] };
      failAudit = true;
      await mutate(operation).expect(500);
      expect(users[1]).toEqual(before);
      expect(logs).toEqual([]);
      expect(notificationRows).toEqual([]);
      expect(committed).toBe(false);
    },
  );
  it.each(['suspend', 'reactivate'] as const)(
    'does not audit or notify failed owner %s',
    async (operation) => {
      if (operation === 'reactivate') users[1].status = UserStatus.SUSPENDED;
      failOwner = true;
      await mutate(operation).expect(500);
      expect(trace.auditCreate).not.toHaveBeenCalled();
      expect(notificationRows).toEqual([]);
    },
  );
  it.each(['suspend', 'reactivate'] as const)(
    'rolls back %s and audit when transactional notification fails',
    async (operation) => {
      const originalStatus =
        operation === 'reactivate' ? UserStatus.SUSPENDED : UserStatus.ACTIVE;
      users[1].status = originalStatus;
      failNotification = true;
      const response = await mutate(operation).expect(500);
      expect(users[1].status).toBe(originalStatus);
      expect(logs).toEqual([]);
      expect(notificationRows).toEqual([]);
      expect(committed).toBe(false);
      expect(JSON.stringify(response.body)).not.toContain('private');
      expect(notificationModel.create).toHaveBeenCalledTimes(1);
      failNotification = false;
      await mutate(operation).expect(200);
      expect(logs).toHaveLength(1);
      expect(notificationRows).toHaveLength(1);
    },
  );
  it('documents account status and preserves the separate provider mutation routes', () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    expect(doc.components?.schemas?.ModeratorStatusResponseDto).toBeDefined();
    expect(
      doc.paths['/api/admin/users/{id}/suspend'].patch!.responses['200'],
    ).toHaveProperty('content');
    expect(
      Object.keys(doc.paths).filter((path) =>
        /providers.*(deactivate|reactivate)/.test(path),
      ),
    ).toHaveLength(2);
  });
});
