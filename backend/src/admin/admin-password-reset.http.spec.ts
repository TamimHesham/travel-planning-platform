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
let lastDiagnostic = '';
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
    if (options.session) expect(options.session).toBe(session);
    if (failOwner) {
      lastDiagnostic = `secret-driver-diagnostic ${update.$set.passwordHash}`;
      throw new Error(lastDiagnostic);
    }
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
    if (failAudit) {
      lastDiagnostic = `secret-audit-diagnostic ${users[1].passwordHash}`;
      throw new Error(lastDiagnostic);
    }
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
    JwtModule.register({ secret: 'acc07a-offline-test-key-only' }),
  ],
  providers: [JwtAuthGuard, RolesGuard],
  exports: [JwtModule, JwtAuthGuard, RolesGuard],
})
class OfflineAuthModule {}

import { AuthService } from '../auth/auth.service';
import * as bcrypt from 'bcrypt';
import { UsersController } from '../users/users.controller';
import { hashRefreshToken } from '../auth/utils/refresh-token.util';

const logger = {
  log: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
  debug: jest.fn(),
  verbose: jest.fn(),
  fatal: jest.fn(),
};
const eligibleRoles = [
  UserRole.TRAVELER,
  UserRole.MODERATOR,
  UserRole.AIRLINE_MODERATOR,
  UserRole.HOTEL_MODERATOR,
];
const oldRefresh = 'a'.repeat(64);

describe('ACC-07a guarded HTTP, owner reset and forced change (offline)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let auth: AuthService;
  let originalHash: string;
  beforeAll(async () => {
    originalHash = await bcrypt.hash('OriginalPassword123', 4);
    const module = await isolateAdminPersistence(
      Test.createTestingModule({
        imports: [AdminModule, UsersModule, AuthModule],
        controllers: [UsersController],
      }),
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
    app.useLogger(logger);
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
    lastDiagnostic = '';
    logs = [];
    users = [
      {
        _id: new Types.ObjectId(actorId),
        id: actorId,
        firstName: 'Test',
        lastName: 'Admin',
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
        firstName: 'Test',
        lastName: 'Account',
        email: 'account@example.test',
        role: UserRole.TRAVELER,
        status: UserStatus.ACTIVE,
        tokenVersion: 1,
        passwordHash: originalHash,
        mustChangePassword: false,
        refreshTokenHash: hashRefreshToken(oldRefresh),
        refreshTokenExpiresAt: new Date(Date.now() + 100000),
        lastActivityAt: new Date(),
        passwordResetTokenHash: 'old-reset-hash',
        passwordResetExpiresAt: new Date(Date.now() + 100000),
        failedLoginAttempts: 5,
        lockedUntil: new Date(Date.now() + 60000),
      },
    ];
  });
  function cookie(id = actorId, version = 3) {
    return `access_token=${jwt.sign({ sub: id, tokenVersion: version }, { expiresIn: '5m' })}`;
  }
  function reset(id = targetId, body: Row = {}) {
    return request(app.getHttpServer())
      .patch(`/api/admin/users/${id}/reset-password`)
      .set('Cookie', cookie())
      .send(body);
  }
  function profile(authCookie: string) {
    return request(app.getHttpServer())
      .get('/api/users/profile')
      .set('Cookie', authCookie);
  }
  function change(
    authCookie: string,
    currentPassword: string,
    newPassword: string,
  ) {
    return request(app.getHttpServer())
      .patch('/api/users/change-password')
      .set('Cookie', authCookie)
      .send({ currentPassword, newPassword });
  }
  function assertNotLogged(secret: string) {
    expect(
      JSON.stringify(
        Object.values(logger).flatMap((method) => method.mock.calls),
      ),
    ).not.toContain(secret);
    expect(JSON.stringify(logs)).not.toContain(secret);
  }

  it.each(eligibleRoles)(
    'resets %s through owner persistence, returns confidential handoff and creates one safe audit',
    async (role) => {
      users[1].role = role;
      const response = await reset().expect(200);
      expect(Object.keys(response.body).sort()).toEqual([
        'message',
        'mustChangePassword',
        'temporaryPassword',
        'userId',
      ]);
      expect(response.body).toMatchObject({
        message: 'Password reset successfully',
        userId: targetId,
        mustChangePassword: true,
      });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers.pragma).toBe('no-cache');
      const temporary = response.body.temporaryPassword;
      expect(typeof temporary).toBe('string');
      expect(temporary.length).toBeGreaterThanOrEqual(8);
      expect(/[A-Za-z]/.test(temporary) && /[0-9]/.test(temporary)).toBe(true);
      expect(await bcrypt.compare(temporary, users[1].passwordHash)).toBe(true);
      expect(users[1].passwordHash).not.toBe(originalHash);
      expect(users[1]).not.toHaveProperty('temporaryPassword');
      expect(users[1]).toMatchObject({
        role,
        status: UserStatus.ACTIVE,
        mustChangePassword: true,
        tokenVersion: 2,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      for (const field of [
        'refreshTokenHash',
        'refreshTokenExpiresAt',
        'lastActivityAt',
        'passwordResetTokenHash',
        'passwordResetExpiresAt',
      ])
        expect(users[1]).not.toHaveProperty(field);
      expect(trace.userUpdate).toHaveBeenCalledTimes(1);
      expect(trace.userUpdate.mock.calls[0][2]).toMatchObject({ session });
      expect(trace.auditCreate).toHaveBeenCalledTimes(1);
      expect(trace.auditCreate.mock.calls[0][1]).toEqual({ session });
      expect(logs[0]).toMatchObject({
        action: AuditAction.RESET_PASSWORD,
        targetType: role === UserRole.TRAVELER ? 'user' : 'moderator',
      });
      expect(logs[0].actorId.toString()).toBe(actorId);
      expect(logs[0].targetId.toString()).toBe(targetId);
      expect(session.endSession).toHaveBeenCalledTimes(1);
      assertNotLogged(temporary);
      assertNotLogged(users[1].passwordHash);
      const listing = await request(app.getHttpServer())
        .get('/api/admin/audit-logs')
        .set('Cookie', cookie())
        .expect(200);
      expect(JSON.stringify(listing.body)).not.toContain(temporary);
      expect(JSON.stringify(listing.body)).not.toContain(users[1].passwordHash);
    },
  );

  it.each(eligibleRoles)(
    'preserves suspended %s account state while resetting credentials',
    async (role) => {
      users[1].role = role;
      users[1].status = UserStatus.SUSPENDED;
      const response = await reset().expect(200);
      expect(users[1].status).toBe(UserStatus.SUSPENDED);
      expect(users[1].mustChangePassword).toBe(true);
      await expect(
        auth.login({
          email: 'account@example.test',
          password: response.body.temporaryPassword,
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      assertNotLogged(response.body.temporaryPassword);
    },
  );

  it('revokes old access/refresh/reset credentials using Member 1 behavior', async () => {
    const oldCookie = cookie(targetId, 1);
    await reset().expect(200);
    await profile(oldCookie).expect(401);
    await expect(auth.refreshSession(oldRefresh)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(users[1]).not.toHaveProperty('passwordResetTokenHash');
    expect(users[1]).not.toHaveProperty('passwordResetExpiresAt');
  });

  it('requires a new rules-compliant password through the real guarded owner change-password route', async () => {
    const response = await reset().expect(200);
    const temporary = response.body.temporaryPassword;
    const login = await auth.login({
      email: 'account@example.test',
      password: temporary,
    });
    expect(login.user.mustChangePassword).toBe(true);
    const temporaryCookie = `access_token=${login.accessToken}`;
    const blocked = await profile(temporaryCookie).expect(403);
    expect(blocked.body.message).toContain('change');
    for (const newPassword of ['short1', 'abcdefgh', '12345678']) {
      await change(temporaryCookie, temporary, newPassword).expect(400);
      expect(users[1].mustChangePassword).toBe(true);
      assertNotLogged(newPassword);
    }
    await change(temporaryCookie, temporary, temporary).expect(400);
    const changed = await change(
      temporaryCookie,
      temporary,
      'ReplacementPassword456',
    ).expect(200);
    expect(changed.body).not.toHaveProperty('temporaryPassword');
    expect(users[1].mustChangePassword).toBe(false);
    await profile(temporaryCookie).expect(401);
    const fresh = await auth.login({
      email: 'account@example.test',
      password: 'ReplacementPassword456',
    });
    expect(fresh.user.mustChangePassword).toBe(false);
    await profile(`access_token=${fresh.accessToken}`).expect(200);
    expect(logs).toHaveLength(1);
    assertNotLogged(temporary);
    assertNotLogged('ReplacementPassword456');
  });

  it('keeps repeat resets valid and replaces the prior temporary credential', async () => {
    const first = await reset().expect(200),
      second = await reset().expect(200);
    expect(first.body.temporaryPassword).not.toBe(
      second.body.temporaryPassword,
    );
    expect(
      await bcrypt.compare(first.body.temporaryPassword, users[1].passwordHash),
    ).toBe(false);
    expect(
      await bcrypt.compare(
        second.body.temporaryPassword,
        users[1].passwordHash,
      ),
    ).toBe(true);
    expect(users[1].tokenVersion).toBe(3);
    expect(logs).toHaveLength(2);
    assertNotLogged(first.body.temporaryPassword);
    assertNotLogged(second.body.temporaryPassword);
  });

  it('rejects missing, invalid, expired and revoked administrator authentication', async () => {
    const path = `/api/admin/users/${targetId}/reset-password`;
    await request(app.getHttpServer()).patch(path).expect(401);
    await request(app.getHttpServer())
      .patch(path)
      .set('Cookie', 'access_token=invalid')
      .expect(401);
    users[0].tokenVersion = 4;
    await reset().expect(401);
    const expired = jwt.sign(
      { sub: actorId, tokenVersion: 4 },
      { expiresIn: -1 },
    );
    await request(app.getHttpServer())
      .patch(path)
      .set('Cookie', `access_token=${expired}`)
      .expect(401);
    expect(trace.startSession).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
  });
  it.each(eligibleRoles)('rejects %s actors', async (role) => {
    users[0].role = role;
    await reset().expect(403);
    expect(trace.userUpdate).not.toHaveBeenCalled();
    expect(trace.startSession).not.toHaveBeenCalled();
  });
  it.each([UserStatus.SUSPENDED, UserStatus.DELETED])(
    'rejects administrator status %s',
    async (status) => {
      users[0].status = status;
      await reset().expect(401);
      expect(trace.startSession).not.toHaveBeenCalled();
    },
  );
  it('preserves forced-change and inactivity restrictions for the administrator', async () => {
    users[0].mustChangePassword = true;
    await reset().expect(403);
    users[0].mustChangePassword = false;
    users[0].lastActivityAt = new Date(0);
    await reset().expect(401);
    expect(trace.startSession).not.toHaveBeenCalled();
  });
  it.each(['bad', '123', 'g'.repeat(24), '507f1f77bcf86cd7994390120'])(
    'rejects invalid path ID %s before transaction creation',
    async (id) => {
      await reset(id).expect(400);
      expect(trace.startSession).not.toHaveBeenCalled();
      expect(trace.userUpdate).not.toHaveBeenCalled();
    },
  );
  it('accepts a valid uppercase ObjectId', async () => {
    await reset(targetId.toUpperCase()).expect(200);
    expect(logs[0].targetId.toString()).toBe(targetId);
  });
  it('rejects absent targets', async () => {
    await reset(providerId).expect(404);
    expect(trace.userUpdate).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
  });
  it('rejects administrator/self-reset', async () => {
    await reset(actorId).expect(403);
    expect(trace.userUpdate).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
  });
  it('rejects unknown roles', async () => {
    users[1].role = 'unknown';
    await reset().expect(403);
    expect(trace.userUpdate).not.toHaveBeenCalled();
  });
  it.each(eligibleRoles)('rejects deleted %s targets', async (role) => {
    users[1].role = role;
    users[1].status = UserStatus.DELETED;
    await reset().expect(409);
    expect(trace.userUpdate).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
  });
  it('preserves the bodiless workflow and ignores submitted credential/actor/status overrides', async () => {
    const response = await reset(targetId, {
      password: 'UntrustedSubmitted123',
      actorId: providerId,
      targetId: actorId,
      status: 'deleted',
      mustChangePassword: false,
    }).expect(200);
    expect(response.body.temporaryPassword).not.toBe('UntrustedSubmitted123');
    expect(users[1].mustChangePassword).toBe(true);
    expect(logs[0].actorId.toString()).toBe(actorId);
    expect(logs[0].targetId.toString()).toBe(targetId);
    assertNotLogged('UntrustedSubmitted123');
  });

  it('rolls back a failed owner write and suppresses sensitive driver diagnostics', async () => {
    const before = { ...users[1] };
    failOwner = true;
    const response = await reset().expect(500);
    expect(users[1]).toEqual(before);
    expect(trace.auditCreate).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
    expect(response.body.message).toBe('Administrator password reset failed');
    expect(lastDiagnostic).not.toBe('');
    expect(JSON.stringify(response.body)).not.toContain(lastDiagnostic);
    assertNotLogged(lastDiagnostic);
    const failedHash = trace.userUpdate.mock.calls[0][1].$set.passwordHash;
    assertNotLogged(failedHash);
    expect(JSON.stringify(response.body)).not.toContain(failedHash);
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });
  it('rolls back credentials and avoids handoff when audit insertion fails', async () => {
    const before = { ...users[1] };
    failAudit = true;
    const response = await reset().expect(500);
    expect(users[1]).toEqual(before);
    expect(logs).toEqual([]);
    expect(response.body).not.toHaveProperty('temporaryPassword');
    expect(response.body.message).toBe('Administrator password reset failed');
    assertNotLogged(lastDiagnostic);
    const failedHash = trace.userUpdate.mock.calls[0][1].$set.passwordHash;
    assertNotLogged(failedHash);
    expect(JSON.stringify(response.body)).not.toContain(failedHash);
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });
  it('preserves owner conditional-update rejection without claiming success', async () => {
    const before = { ...users[1] };
    rejectUpdate = true;
    await reset().expect(400);
    expect(users[1]).toEqual(before);
    expect(logs).toEqual([]);
  });
  it('documents the real guarded route and intended password response without populated examples', () => {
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
    const operation =
      document.paths['/api/admin/users/{id}/reset-password'].patch!;
    expect(operation.security).toContainEqual({ access_token: [] });
    expect(operation.requestBody).toBeUndefined();
    for (const code of ['200', '400', '401', '403', '404', '409'])
      expect(operation.responses).toHaveProperty(code);
    expect(
      document.components?.schemas?.AdminPasswordResetResponseDto,
    ).toMatchObject({
      properties: {
        temporaryPassword: { format: 'password', readOnly: true },
        userId: expect.anything(),
        mustChangePassword: expect.anything(),
      },
    });
    expect(
      JSON.stringify(
        document.components?.schemas?.AdminPasswordResetResponseDto,
      ),
    ).not.toMatch(/example|default|passwordHash|resetToken/);
    expect(
      document.paths['/api/admin/users/{id}/reset-password'].post,
    ).toBeDefined();
  });
});
