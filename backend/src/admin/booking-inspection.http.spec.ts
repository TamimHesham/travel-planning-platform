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
import { BOOKING_INSPECTION_READER } from './booking-inspection.reader';
import { BookingInspectionService } from './booking-inspection.service';
import { InspectionBookingStatus } from './dto/booking-inspection.dto';

const actorId = '507f1f77bcf86cd799439011';
let actor: Record<string, any>;
const users = {
  findById: jest.fn(async () => actor),
  updateLastActivity: jest.fn(async () => true),
};
const forbidden = jest.fn(() => {
  throw new Error(
    'Booking inspection must not read/write owner infrastructure',
  );
});
const connection = {
  model: forbidden,
  collection: forbidden,
  startSession: forbidden,
};
const audit = { create: forbidden };
const reader = { readPage: jest.fn(async () => ({ items: [], total: 0 })) };
@Module({
  providers: [{ provide: UsersService, useValue: users }],
  exports: [UsersService],
})
class OfflineUsersModule {}

// GEN-10 report reads remain offline in unrelated regression suites.
@Module({
  providers: [{ provide: ReportsService, useValue: {} }],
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

describe('ACC-17 guarded HTTP boundary with integrated read service', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let inspection: jest.SpyInstance;
  let read: jest.SpyInstance;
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
      .overrideProvider(BOOKING_INSPECTION_READER)
      .useValue(reader)
      .compile();
    inspection = jest.spyOn(
      module.get(BookingInspectionService),
      'listBookings',
    );
    read = jest.spyOn(module.get(BOOKING_INSPECTION_READER), 'readPage');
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
  });
  function get(query: Record<string, unknown> = {}, version = 1) {
    return request(app.getHttpServer())
      .get('/api/admin/bookings')
      .set(
        'Cookie',
        `access_token=${jwt.sign({ sub: actorId, tokenVersion: version }, { expiresIn: '5m' })}`,
      )
      .query(query);
  }
  it('returns a validated page from the integrated reader', async () => {
    const res = await get().expect(200);
    expect(res.body).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 0,
    });
    expect(read).toHaveBeenCalledTimes(1);
    expect(inspection).toHaveBeenCalledTimes(1);
    expect(users.updateLastActivity).toHaveBeenCalledWith(actorId);
  });
  it.each(Object.values(InspectionBookingStatus))(
    'validates lowercase %s through the integrated service',
    async (status) => {
      await get({
        type: 'flight',
        status,
        from: '2026-11-01',
        to: '2026-11-30',
        page: '2',
      }).expect(200);
    },
  );
  it.each(['flight', 'hotel'])(
    'accepts %s and one-sided date bounds',
    async (type) => {
      await get({ type, from: '2026-11-01' }).expect(200);
      await get({ type, to: '2026-11-01' }).expect(200);
    },
  );
  it('rejects missing or invalid authentication', async () => {
    await request(app.getHttpServer()).get('/api/admin/bookings').expect(401);
    await request(app.getHttpServer())
      .get('/api/admin/bookings')
      .set('Cookie', 'access_token=invalid')
      .expect(401);
    await get({}, 2).expect(401);
  });
  it.each(Object.values(UserRole).filter((r) => r !== UserRole.ADMIN))(
    'forbids %s',
    async (role) => {
      actor.role = role;
      await get().expect(403);
    },
  );
  it.each([UserStatus.SUSPENDED, UserStatus.DELETED])(
    'rejects inactive admin %s',
    async (status) => {
      actor.status = status;
      await get().expect(401);
    },
  );
  it('preserves mandatory-password-change and inactivity enforcement', async () => {
    actor.mustChangePassword = true;
    await get().expect(403);
    actor.mustChangePassword = false;
    users.updateLastActivity.mockResolvedValue(false);
    await get().expect(401);
  });
  it.each([
    { type: 'airline' },
    { status: 'unknown' },
    { page: '0' },
    { page: '-1' },
    { page: '1.5' },
    { page: '1e2' },
    { page: '' },
    { page: '9007199254740991' },
    { page: ['1', '2'] },
    { status: ['confirmed', 'cancelled'] },
    { from: '2026-02-30' },
    { to: '2026-11-13T00:00:00Z' },
    { from: '2026-11-14', to: '2026-11-13' },
    { limit: '10' },
    { pageSize: '10' },
    { sort: 'amount' },
    { userId: actorId },
    { 'status[$ne]': 'cancelled' },
  ])('rejects invalid or unsupported filters with 400', async (query) => {
    await get(query).expect(400);
    expect(read).not.toHaveBeenCalled();
  });
  it('documents the integrated success response, guards and filters', () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const op = doc.paths['/api/admin/bookings'].get!;
    expect(op.security).toContainEqual({ access_token: [] });
    for (const code of ['200']) expect(op.responses).toHaveProperty(code);
    expect(op.responses).toHaveProperty('200');
    expect(op.parameters).toEqual(
      expect.arrayContaining(
        ['type', 'status', 'from', 'to', 'page'].map((name) =>
          expect.objectContaining({ name, in: 'query' }),
        ),
      ),
    );
    expect(JSON.stringify(op)).not.toContain('passwordHash');
  });
});
