import { RegisteredUserStatusService } from './registered-user-status.service';
import { ModeratorProviderStatusService } from './moderator-provider-status.service';
import { ModeratorCreationService } from './moderator-creation.service';
import { AdminPasswordResetService } from './admin-password-reset.service';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HotelsController } from '../hotels/hotels.controller';
import { HotelsService } from '../hotels/hotels.service';
import {
  ItinerariesController,
  PublicItinerariesController,
} from '../itineraries/itineraries.controller';
import { ItinerariesService } from '../itineraries/itineraries.service';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { ProviderBookingsController } from './provider-bookings.controller';
import { AdminController } from './admin.controller';
import { AccountLifecycleService } from '../users/account-lifecycle.service';
import { ProviderStatusPersistenceService } from './provider-status-persistence.service';
import { UsersService } from '../users/users.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AdminService } from './admin.service';
import { BookingInspectionService } from './booking-inspection.service';
import { UserRole, UserStatus } from '../users/schemas/user.schema';
import { Types } from 'mongoose';
import { jest } from '@jest/globals';

const adminId = new Types.ObjectId().toString();
const targetId = new Types.ObjectId().toString();

describe('Task 1 live HTTP wiring with isolated dependencies', () => {
  let app: any;
  let role = UserRole.ADMIN;
  let active = true;
  const providerId = new Types.ObjectId().toString();
  const flightId = new Types.ObjectId().toString();
  let assignedProviderId: string | null = null;
  const listBookings = jest.fn<any>();
  const listAccounts = jest.fn<any>();
  const auditList = jest.fn<any>();
  const reset = jest.fn<any>();
  const record = jest.fn<any>();
  const endSession = jest.fn<any>();
  const publicId = new Types.ObjectId();
  const privateId = new Types.ObjectId();
  const itineraries = [
    { _id: publicId, ownerId: adminId, isPublic: true },
    { _id: privateId, ownerId: adminId, isPublic: false },
  ];

  beforeAll(async () => {
    const itineraryModel = {
      findOne(filter: {
        _id: Types.ObjectId;
        ownerId?: Types.ObjectId;
        isPublic?: boolean;
      }) {
        const exec = async () => {
          const item = itineraries.find(
            (item) =>
              item._id.equals(filter._id) &&
              (filter.ownerId === undefined ||
                item.ownerId === String(filter.ownerId)) &&
              (filter.isPublic === undefined ||
                item.isPublic === filter.isPublic),
          );
          return item && { ...item, toObject: () => item };
        };
        return { select: () => ({ exec }), exec };
      },
    };
    const itinerariesService = new ItinerariesService(
      itineraryModel as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { findById: async () => null } as never,
    );
    const module = await Test.createTestingModule({
      controllers: [
        AdminController,
        ProviderBookingsController,
        HotelsController,
        PublicItinerariesController,
        ItinerariesController,
      ],
      providers: [
        JwtAuthGuard,
        { provide: HotelsService, useValue: {} },
        { provide: ItinerariesService, useValue: itinerariesService },
        ...[
          RegisteredUserStatusService,
          ModeratorProviderStatusService,
          ModeratorCreationService,
          AdminPasswordResetService,
        ].map((provide) => ({ provide, useValue: {} })),
        {
          provide: AccountLifecycleService,
          useValue: { notifyAccount: async () => {} },
        },
        {
          provide: ProviderStatusPersistenceService,
          useValue: { setActive: async () => ({}) },
        },
        {
          provide: UsersService,
          useValue: {
            findById: async (id: string) => ({
              _id: new Types.ObjectId(id),
              role,
              status: active ? UserStatus.ACTIVE : UserStatus.SUSPENDED,
              tokenVersion: 0,
              assignedProviderId,
            }),
            updateLastActivity: async () => true,
            adminResetPassword: reset,
          },
        },
        {
          provide: JwtService,
          useValue: {
            verifyAsync: async (token: string) => ({
              sub: token === 'unrelated' ? targetId : adminId,
              tokenVersion: 0,
            }),
          },
        },
        { provide: AdminService, useValue: { listAccounts } },
        { provide: BookingInspectionService, useValue: { listBookings } },
        {
          provide: AuditLogsService,
          useValue: { list: auditList, create: record },
        },
        {
          provide: getConnectionToken(),
          useValue: {
            model: () => ({
              findById: () => ({
                select: () => ({
                  session: () => ({
                    lean: () => ({
                      exec: async () => ({ role: UserRole.TRAVELER }),
                    }),
                  }),
                }),
              }),
            }),
            collection: () => ({
              findOne: async () => ({
                airlineId: new Types.ObjectId(providerId),
                moderatorId: new Types.ObjectId(adminId),
              }),
            }),
            startSession: async () => ({
              withTransaction: async (fn: any) => fn(),
              endSession,
            }),
          },
        },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    SwaggerModule.setup('api/docs', app, document);
    await app.init();
  });
  beforeEach(() => {
    role = UserRole.ADMIN;
    active = true;
    assignedProviderId = null;
    jest.clearAllMocks();
    listBookings.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 0,
    });
    listAccounts.mockResolvedValue({ items: [] });
    auditList.mockResolvedValue({ items: [] });
    reset.mockResolvedValue({
      temporaryPassword: 'MustNeverBeReturned9',
      mustChangePassword: true,
    });
    record.mockResolvedValue({});
  });
  afterAll(async () => app.close());

  it('requires a cookie and an active admin before inspecting bookings', async () => {
    await request(app.getHttpServer()).get('/api/admin/bookings').expect(401);
    role = UserRole.TRAVELER;
    await request(app.getHttpServer())
      .get('/api/admin/bookings')
      .set('Cookie', 'access_token=test')
      .expect(403);
    role = UserRole.ADMIN;
    active = false;
    await request(app.getHttpServer())
      .get('/api/admin/bookings')
      .set('Cookie', 'access_token=test')
      .expect(401);
    expect(listBookings).not.toHaveBeenCalled();
  });
  it('forwards validated booking filters and rejects invalid input', async () => {
    await request(app.getHttpServer())
      .get('/api/admin/bookings?type=hotel&status=Confirmed&page=2')
      .set('Cookie', 'access_token=test')
      .expect(200);
    expect(listBookings).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'hotel', status: 'confirmed', page: 2 }),
    );
    await request(app.getHttpServer())
      .get('/api/admin/bookings?page=0')
      .set('Cookie', 'access_token=test')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/admin/bookings?userId=override')
      .set('Cookie', 'access_token=test')
      .expect(400);
    expect(listBookings).toHaveBeenCalledTimes(1);
  });
  it('exposes fixed-size account listing and filterable audit routes', async () => {
    await request(app.getHttpServer())
      .get('/api/admin/accounts?page=2&role=traveler')
      .set('Cookie', 'access_token=test')
      .expect(200);
    expect(listAccounts).toHaveBeenCalledWith(
      expect.objectContaining({ page: 2, role: 'traveler' }),
    );
    await request(app.getHttpServer())
      .get('/api/admin/audit-logs/search?action=suspend')
      .set('Cookie', 'access_token=test')
      .expect(200);
    expect(auditList).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'suspend' }),
    );
  });
  it('serves public itinerary details to guests and protects private details', async () => {
    const http = request(app.getHttpServer());
    await http.get(`/api/itineraries/public/${publicId}`).expect(200);
    await http.get(`/api/itineraries/public/${privateId}`).expect(404);
    await http.get(`/api/itineraries/${privateId}`).expect(401);
    role = UserRole.TRAVELER;
    await http
      .get(`/api/itineraries/${privateId}`)
      .set('Cookie', 'access_token=test')
      .expect(200);
    await http
      .get(`/api/itineraries/${privateId}`)
      .set('Cookie', 'access_token=unrelated')
      .expect(404);
    await http
      .get(`/api/itineraries/${publicId}`)
      .set('Cookie', 'access_token=unrelated')
      .expect(404);
  });

  it('serves Swagger with one hotel reservation operation and both itinerary detail routes', async () => {
    const http = request(app.getHttpServer());
    await http.get('/api/docs').expect(200);
    const { body } = await http.get('/api/docs-json').expect(200);
    expect(
      Object.keys(body.paths).filter((path) =>
        /^\/api\/hotels\/\{[^}]+\}\/reservations$/.test(path),
      ),
    ).toEqual(['/api/hotels/{id}/reservations']);
    expect(body.paths['/api/itineraries/public/{id}'].get.summary).toBe(
      'Get a publicly shared itinerary by ID',
    );
    expect(body.paths['/api/itineraries/{id}'].get.summary).toBe(
      'Get my itinerary by ID',
    );
  });

  it('allows administrators and rejects guests, travelers and airline moderators for hotel inspections', async () => {
    const http = request(app.getHttpServer());
    const path = `/api/hotels/${providerId}/reservations`;
    await http.get(path).expect(401);
    for (const unauthorizedRole of [
      UserRole.TRAVELER,
      UserRole.AIRLINE_MODERATOR,
    ]) {
      role = unauthorizedRole;
      await http.get(path).set('Cookie', 'access_token=test').expect(403);
    }
    expect(listBookings).not.toHaveBeenCalled();
    role = UserRole.ADMIN;
    await http.get(path).set('Cookie', 'access_token=test').expect(200);
    expect(listBookings).toHaveBeenCalledWith(expect.anything(), {
      type: 'hotel',
      providerId,
    });
  });

  it('limits hotel moderator inspection to the assigned provider', async () => {
    role = UserRole.HOTEL_MODERATOR;
    assignedProviderId = new Types.ObjectId().toString();
    await request(app.getHttpServer())
      .get(`/api/hotels/${providerId}/reservations`)
      .set('Cookie', 'access_token=test')
      .expect(403);
    expect(listBookings).not.toHaveBeenCalled();
    assignedProviderId = providerId;
    await request(app.getHttpServer())
      .get(`/api/hotels/${providerId}/reservations`)
      .set('Cookie', 'access_token=test')
      .expect(200);
    expect(listBookings).toHaveBeenCalledWith(expect.anything(), {
      type: 'hotel',
      providerId,
    });
  });

  it('limits flight inspection to the assigned airline and rejects client scope overrides', async () => {
    role = UserRole.AIRLINE_MODERATOR;
    assignedProviderId = new Types.ObjectId().toString();
    await request(app.getHttpServer())
      .get(`/api/flights/${flightId}/bookings`)
      .set('Cookie', 'access_token=test')
      .expect(403);
    assignedProviderId = providerId;
    await request(app.getHttpServer())
      .get(`/api/flights/${flightId}/bookings`)
      .set('Cookie', 'access_token=test')
      .expect(200);
    expect(listBookings).toHaveBeenCalledWith(expect.anything(), {
      type: 'flight',
      providerId,
      flightId,
    });
    await request(app.getHttpServer())
      .get(`/api/flights/${flightId}/bookings?providerId=override`)
      .set('Cookie', 'access_token=test')
      .expect(400);
    expect(listBookings).toHaveBeenCalledTimes(1);
  });

  it('sets the admin-chosen password, uses the verified actor, and omits credentials', async () => {
    const response = await request(app.getHttpServer())
      .post(`/api/admin/users/${targetId}/reset-password`)
      .set('Cookie', 'access_token=test')
      .send({ password: 'TemporarySecret9' })
      .expect(201);
    expect(reset).toHaveBeenCalledWith(
      targetId,
      expect.anything(),
      'TemporarySecret9',
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ performedBy: adminId, targetUserId: targetId }),
      expect.anything(),
    );
    expect(JSON.stringify(response.body)).not.toMatch(
      /TemporarySecret|MustNeverBeReturned|temporaryPassword/,
    );
    expect(endSession).toHaveBeenCalledTimes(1);
  });
  it('rejects weak passwords and client-controlled actor or status before writing', async () => {
    for (const body of [
      { password: 'weak' },
      { password: 'TemporarySecret9', performedBy: targetId },
      { password: 'TemporarySecret9', mustChangePassword: false },
    ]) {
      await request(app.getHttpServer())
        .post(`/api/admin/users/${targetId}/reset-password`)
        .set('Cookie', 'access_token=test')
        .send(body)
        .expect(400);
    }
    expect(reset).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
  it('does not report success when audit persistence fails and always ends the session', async () => {
    record.mockRejectedValueOnce(new Error('database failure'));
    await request(app.getHttpServer())
      .post(`/api/admin/users/${targetId}/reset-password`)
      .set('Cookie', 'access_token=test')
      .send({ password: 'TemporarySecret9' })
      .expect(500);
    expect(endSession).toHaveBeenCalledTimes(1);
  });
});
