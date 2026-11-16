import { BlogModule } from '../blog/blog.module';
import { ReportsService } from '../blog/reports.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { NotificationsService } from '../notifications/notifications.service';
import { AirlinesController } from '../airlines/airlines.controller';
import { AirlineCancellationPolicy } from '../airlines/schemas/airline-cancellation-policy.schema';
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
let duplicateRace = false;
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
    if (duplicateRace)
      throw {
        code: 11000,
        message: 'sensitive-duplicate-diagnostic',
        keyValue: { passwordHash: this.passwordHash },
      };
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
@Module({providers:[{provide:ReportsService,useValue:{}}],exports:[ReportsService]})
class OfflineBlogModule {}


// ACC-15 notification calls are isolated from owner infrastructure in regressions.
@Module({ providers: [{ provide: NotificationsService, useValue: { create: async () => ({}) } }], exports: [NotificationsService] })
class OfflineNotificationsModule {}


// ACC-13 adds an owner module import; regressions keep its lookup offline.
const airlineFind = jest.fn((id: string) => ({
  exec: async () =>
    same(id, providerId)
      ? { _id: new Types.ObjectId(providerId), name: 'Test Airline' }
      : null,
}));
@Module({
  providers: [
    AirlinesService,
    {
      provide: getModelToken(Airline.name),
      useValue: { findById: airlineFind },
    },
    {
      provide: getModelToken(AirlineCancellationPolicy.name),
      useValue: { findOne: () => ({ exec: async () => null }) },
    },
  ],
  exports: [AirlinesService],
})
class OfflineAirlinesModule {}

@Module({
  imports: [
    UsersModule,
    JwtModule.register({ secret: 'acc13-offline-test-key-only' }),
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
const body = () => ({
  firstName: '  New  ',
  lastName: '  Moderator  ',
  email: '  NEW@EXAMPLE.TEST  ',
  role: UserRole.AIRLINE_MODERATOR,
  assignedProviderId: providerId,
  temporaryPassword: 'SyntheticInitial123',
});

describe('ACC-13 production creation and owner authorization (offline)', () => {
  let app: INestApplication;
  let auth: AuthService;
  let jwt: JwtService;
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AdminModule, UsersModule, AuthModule, AirlinesModule],
      controllers: [UsersController, AirlinesController],
    })
      .overrideModule(NotificationsModule).useModule(OfflineNotificationsModule)
      .overrideModule(BlogModule).useModule(OfflineBlogModule)
      .overrideModule(UsersModule)
      .useModule(OfflineUsersModule)
      .overrideModule(AuthModule)
      .useModule(OfflineAuthModule)
      .overrideModule(AirlinesModule)
      .useModule(OfflineAirlinesModule)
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
    failOwner = false;
    failAudit = false;
    duplicateRace = false;
    rejectUpdate = false;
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
    ];
  });
  function cookie() {
    return `access_token=${jwt.sign({ sub: actorId, tokenVersion: 3 }, { expiresIn: '5m' })}`;
  }
  function create(input: Row = body()) {
    return request(app.getHttpServer())
      .post('/api/admin/moderators')
      .set('Cookie', cookie())
      .send(input);
  }
  function assertSafe(secret: string) {
    expect(JSON.stringify(logs)).not.toContain(secret);
    expect(
      JSON.stringify(
        Object.values(logger).flatMap((method) => method.mock.calls),
      ),
    ).not.toContain(secret);
  }

  it('creates one airline moderator with owner hashing, normalized assignment, safe response and one transactional audit', async () => {
    const response = await create({
      ...body(),
      assignedProviderId: providerId.toUpperCase(),
    }).expect(201);
    expect(response.body.message).toBe('Moderator created successfully');
    expect(response.body.moderator).toMatchObject({
      firstName: 'New',
      lastName: 'Moderator',
      email: 'new@example.test',
      role: 'airline_moderator',
      status: 'active',
      assignedProviderId: providerId,
      mustChangePassword: true,
    });
    expect(Object.keys(response.body.moderator).sort()).toEqual(
      [
        'id',
        'firstName',
        'lastName',
        'email',
        'role',
        'status',
        'assignedProviderId',
        'mustChangePassword',
      ].sort(),
    );
    expect(users).toHaveLength(2);
    expect(trace.userSave).toHaveBeenCalledTimes(1);
    expect(trace.userSave).toHaveBeenCalledWith({ session });
    expect(
      await bcrypt.compare(body().temporaryPassword, users[1].passwordHash),
    ).toBe(true);
    expect(users[1]).not.toHaveProperty('temporaryPassword');
    expect(users[1].assignedProviderId).toBe(providerId);
    expect(airlineFind).toHaveBeenCalledWith(providerId.toUpperCase());
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      action: AuditAction.CREATE,
      targetType: AuditTargetType.MODERATOR,
      details: { assignedProviderId: providerId },
    });
    expect(logs[0].actorId.toString()).toBe(actorId);
    expect(logs[0].targetId.toString()).toBe(response.body.moderator.id);
    expect(trace.auditCreate.mock.calls[0][1]).toEqual({ session });
    expect(session.endSession).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(response.body)).not.toContain(
      body().temporaryPassword,
    );
    assertSafe(body().temporaryPassword);
    assertSafe(users[1].passwordHash);
  });
  it('enforces forced first password change and actual assigned-airline authorization through owner controllers', async () => {
    await create().expect(201);
    const login = await auth.login({
      email: 'new@example.test',
      password: body().temporaryPassword,
    });
    expect(login.user.mustChangePassword).toBe(true);
    await request(app.getHttpServer())
      .get(`/api/airlines/${providerId}/cancellation-policy`)
      .set('Cookie', `access_token=${login.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .patch('/api/users/change-password')
      .set('Cookie', `access_token=${login.accessToken}`)
      .send({
        currentPassword: body().temporaryPassword,
        newPassword: 'ReplacementPassword456',
      })
      .expect(200);
    const fresh = await auth.login({
      email: 'new@example.test',
      password: 'ReplacementPassword456',
    });
    await request(app.getHttpServer())
      .get(`/api/airlines/${providerId}/cancellation-policy`)
      .set('Cookie', `access_token=${fresh.accessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/airlines/${targetId}/cancellation-policy`)
      .set('Cookie', `access_token=${fresh.accessToken}`)
      .expect(403);
    expect(logs).toHaveLength(1);
    assertSafe(body().temporaryPassword);
    assertSafe('ReplacementPassword456');
  });
  it('rejects an existing normalized email without creating or auditing another account', async () => {
    await create().expect(201);
    await create({ ...body(), email: ' NEW@EXAMPLE.TEST ' }).expect(409);
    expect(users).toHaveLength(2);
    expect(trace.userSave).toHaveBeenCalledTimes(1);
    expect(logs).toHaveLength(1);
  });
  it('handles a unique-index duplicate race safely', async () => {
    duplicateRace = true;
    const response = await create().expect(409);
    expect(users).toHaveLength(1);
    expect(logs).toEqual([]);
    expect(JSON.stringify(response.body)).not.toContain(
      'sensitive-duplicate-diagnostic',
    );
    assertSafe(body().temporaryPassword);
  });
  it.each([targetId, actorId])(
    'rejects a missing or wrong-provider-type ID %s with the real airline lookup',
    async (id) => {
      // Neither an existing User nor a hotel-shaped provider identifier can satisfy Airline.findById.
      await create({ ...body(), assignedProviderId: id }).expect(404);
      expect(trace.userSave).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
    },
  );
  it('stops hotel creation before persistence rather than claiming Hotel.moderatorId assignment', async () => {
    const response = await create({
      ...body(),
      role: UserRole.HOTEL_MODERATOR,
    }).expect(503);
    expect(response.body.message).toContain('owner integration');
    expect(users).toHaveLength(1);
    expect(airlineFind).not.toHaveBeenCalled();
    expect(trace.userSave).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
    assertSafe(body().temporaryPassword);
  });
  it.each([
    { firstName: '' },
    { firstName: '   ' },
    { lastName: '' },
    { email: 'invalid' },
    { temporaryPassword: 'short1' },
    { temporaryPassword: 'abcdefgh' },
    { temporaryPassword: '12345678' },
    { temporaryPassword: 'a1'.repeat(65) },
    { temporaryPassword: null },
    { role: 'moderator' },
    { role: 'admin' },
    { role: 'traveler' },
    { assignedProviderId: null },
    { assignedProviderId: 'invalid' },
    { assignedProviderId: [providerId] },
    { providerId },
    { providerType: 'hotel' },
    { airlineId: providerId, hotelId: targetId },
    { providerIds: [providerId, targetId] },
    { mustChangePassword: false },
    { passwordHash: 'private-injected' },
    { actorId },
  ])(
    'rejects invalid or multiple selections and credential overrides: %p',
    async (overrides) => {
      const response = await create({ ...body(), ...overrides }).expect(400);
      expect(trace.userSave).not.toHaveBeenCalled();
      expect(airlineFind).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
      expect(JSON.stringify(response.body)).not.toContain(
        body().temporaryPassword,
      );
      assertSafe(body().temporaryPassword);
    },
  );
  it.each([
    'firstName',
    'lastName',
    'email',
    'temporaryPassword',
    'role',
    'assignedProviderId',
  ])('requires %s', async (field) => {
    const input: Row = body();
    delete input[field];
    await create(input).expect(400);
    expect(trace.userSave).not.toHaveBeenCalled();
  });
  it('requires authentication and rejects invalid/revoked tokens', async () => {
    await request(app.getHttpServer())
      .post('/api/admin/moderators')
      .send(body())
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/admin/moderators')
      .set('Cookie', 'access_token=bad')
      .send(body())
      .expect(401);
    users[0].tokenVersion = 4;
    await create().expect(401);
    expect(trace.userSave).not.toHaveBeenCalled();
  });
  it.each([
    UserRole.TRAVELER,
    UserRole.MODERATOR,
    UserRole.AIRLINE_MODERATOR,
    UserRole.HOTEL_MODERATOR,
  ])('forbids %s actors', async (role) => {
    users[0].role = role;
    await create().expect(403);
    expect(trace.startSession).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
  });
  it.each([UserStatus.SUSPENDED, UserStatus.DELETED])(
    'rejects administrator status %s',
    async (status) => {
      users[0].status = status;
      await create().expect(401);
      expect(trace.userSave).not.toHaveBeenCalled();
    },
  );
  it('preserves mandatory password-change restrictions for administrators', async () => {
    users[0].mustChangePassword = true;
    await create().expect(403);
    expect(trace.userSave).not.toHaveBeenCalled();
  });
  it('does not audit failed account persistence', async () => {
    failOwner = true;
    const response = await create().expect(500);
    expect(response.body.message).toBe('Moderator creation failed');
    expect(users).toHaveLength(1);
    expect(trace.auditCreate).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
    assertSafe(body().temporaryPassword);
  });
  it('rolls back the account when audit insertion fails', async () => {
    failAudit = true;
    const response = await create().expect(500);
    expect(response.body.message).toBe('Moderator creation failed');
    expect(users).toHaveLength(1);
    expect(logs).toEqual([]);
    expect(trace.userSave).toHaveBeenCalledTimes(1);
    expect(session.endSession).toHaveBeenCalledTimes(1);
    assertSafe(body().temporaryPassword);
  });
  it('documents the actual contract, password-safe response and hotel dependency', () => {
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
    const operation = document.paths['/api/admin/moderators'].post!;
    expect(operation.security).toContainEqual({ access_token: [] });
    for (const code of ['201', '400', '401', '403', '404', '409', '503'])
      expect(operation.responses).toHaveProperty(code);
    expect(document.components?.schemas?.CreateModeratorDto).toMatchObject({
      properties: {
        temporaryPassword: { format: 'password', writeOnly: true },
        role: { enum: ['airline_moderator', 'hotel_moderator'] },
        assignedProviderId: expect.anything(),
      },
    });
    expect(
      JSON.stringify(document.components?.schemas?.CreatedModeratorDto),
    ).not.toMatch(/temporaryPassword|passwordHash|token/);
    expect(
      JSON.stringify(document.components?.schemas?.CreateModeratorDto),
    ).not.toContain('example');
    expect(JSON.stringify(document)).not.toContain(body().temporaryPassword);
  });
});
