import {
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
import {
  AuditAction,
  AuditTargetType,
  RecordAuditLogDto,
} from '../audit-logs/dto/audit-log.dto';
import { AdminPlanningTestModule as AdminModule } from '../../test/helpers/admin-planning-test.module';
import {
  ModeratorProviderStatusService,
  planProviderStatusTransition,
} from './moderator-provider-status.service';
import {
  Acc15ProviderType,
  ModeratorStatusResponseDto,
  ModeratorTargetDto,
  ProviderStatusResponseDto,
  ProviderTargetDto,
} from './dto/moderator-provider-status.dto';

const actorId = '507f1f77bcf86cd799439011';
const targetId = '507f1f77bcf86cd799439012';
const provider = (providerType = Acc15ProviderType.AIRLINE) => ({
  providerType,
  providerId: targetId,
});

function setup(status = UserStatus.ACTIVE) {
  const actor = { role: UserRole.ADMIN, status: UserStatus.ACTIVE };
  const moderator = { role: UserRole.MODERATOR, status };
  const users = {
    findById: jest
      .fn()
      .mockImplementation(async (id: string) =>
        id === actorId ? actor : moderator,
      ),
    lockAccount: jest.fn(),
    resetFailedLoginAttempts: jest.fn(),
    createUser: jest.fn(),
  };
  return {
    service: new ModeratorProviderStatusService(
      users as unknown as UsersService,
    ),
    users,
    actor,
    moderator,
  };
}

describe('ACC-15 moderator status boundary (offline)', () => {
  it.each([
    [AuditAction.SUSPEND, UserStatus.ACTIVE, UserStatus.SUSPENDED],
    [AuditAction.REACTIVATE, UserStatus.SUSPENDED, UserStatus.ACTIVE],
  ] as const)(
    'plans %s independently of providers with audit and notification intent',
    async (action, previousStatus, nextStatus) => {
      const { service, users, moderator } = setup(previousStatus);
      Object.freeze(moderator);
      const plan = await service.prepareModeratorStatusChange(
        actorId,
        { targetId },
        action,
      );
      expect(plan).toEqual({
        targetId,
        previousStatus,
        nextStatus,
        requiresInAppNotification: true,
        audit: {
          actorId,
          targetId,
          action,
          targetType: AuditTargetType.MODERATOR,
        },
      });
      expect(
        validateSync(plainToInstance(RecordAuditLogDto, plan.audit)),
      ).toHaveLength(0);
      expect(moderator.status).toBe(previousStatus);
      expect(users.findById.mock.calls).toEqual([[actorId], [targetId]]);
      expect(users.lockAccount).not.toHaveBeenCalled();
      expect(users.resetFailedLoginAttempts).not.toHaveBeenCalled();
    },
  );

  it.each(['suspendModerator', 'reactivateModerator'] as const)(
    '%s never writes or reports a successful audit/notification',
    async (method) => {
      const status =
        method === 'suspendModerator'
          ? UserStatus.ACTIVE
          : UserStatus.SUSPENDED;
      const { service, moderator, users } = setup(status);
      await expect(
        service[method](actorId, { targetId }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(moderator.status).toBe(status);
      expect(users.lockAccount).not.toHaveBeenCalled();
      expect(users.createUser).not.toHaveBeenCalled();
    },
  );

  it.each([
    null,
    [],
    {},
    { targetId: 'invalid' },
    { targetId: null },
    { targetId: [targetId] },
    { targetId, providerId: targetId },
    { targetId, status: 'suspended' },
    { targetId, actorId },
    { targetId, reason: 'extra' },
    { targetId, createdAt: '2026-11-13' },
  ])(
    'rejects invalid/combined moderator input before account reads',
    async (input) => {
      const { service, users } = setup();
      await expect(
        service.suspendModerator(actorId, input),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(users.findById).not.toHaveBeenCalled();
    },
  );

  it.each(['deactivate', 'delete', undefined])(
    'rejects unsupported moderator operations',
    async (action) => {
      const { service, users } = setup();
      await expect(
        service.prepareModeratorStatusChange(actorId, { targetId }, action),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(users.findById).not.toHaveBeenCalled();
    },
  );

  it.each([UserRole.ADMIN, UserRole.TRAVELER])(
    'rejects %s targets without implementing another requirement',
    async (role) => {
      const { service, moderator } = setup();
      moderator.role = role;
      await expect(
        service.suspendModerator(actorId, { targetId }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it('rejects administrator self-suspension and missing moderator targets', async () => {
    const { service, users, actor } = setup();
    await expect(
      service.suspendModerator(actorId, { targetId: actorId }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    users.findById.mockResolvedValueOnce(actor).mockResolvedValueOnce(null);
    await expect(
      service.suspendModerator(actorId, { targetId }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([
    [AuditAction.SUSPEND, UserStatus.SUSPENDED],
    [AuditAction.REACTIVATE, UserStatus.ACTIVE],
    [AuditAction.SUSPEND, UserStatus.DELETED],
    [AuditAction.REACTIVATE, UserStatus.DELETED],
  ] as const)(
    'rejects repeated/deleted moderator transitions',
    async (action, status) => {
      const { service } = setup(status);
      await expect(
        service.prepareModeratorStatusChange(actorId, { targetId }, action),
      ).rejects.toBeInstanceOf(ConflictException);
    },
  );
});

describe('ACC-15 provider transition policy (pure, trusted snapshots only)', () => {
  it.each([
    [Acc15ProviderType.AIRLINE, true, AuditAction.DEACTIVATE, false],
    [Acc15ProviderType.AIRLINE, false, AuditAction.REACTIVATE, true],
    [Acc15ProviderType.HOTEL, true, AuditAction.DEACTIVATE, false],
    [Acc15ProviderType.HOTEL, false, AuditAction.REACTIVATE, true],
  ] as const)(
    'plans %s transition separately, preserves confirmed bookings and requires notifications',
    (type, currentActive, action, nextActive) => {
      const target = Object.freeze(provider(type));
      const plan = planProviderStatusTransition(
        actorId,
        target,
        currentActive,
        action,
      );
      expect(plan).toEqual({
        ...target,
        previousActive: currentActive,
        nextActive,
        providerSearchEligible: nextActive,
        providerBookingEligible: nextActive,
        preserveConfirmedBookings: true,
        requiresInAppNotification: true,
        audit: {
          actorId,
          action,
          targetId,
          targetType:
            type === Acc15ProviderType.AIRLINE
              ? AuditTargetType.AIRLINE
              : AuditTargetType.HOTEL,
        },
      });
      expect(
        validateSync(plainToInstance(RecordAuditLogDto, plan.audit)),
      ).toHaveLength(0);
      expect(plan).not.toHaveProperty('moderatorStatus');
      expect(plan).not.toHaveProperty('cancelBookings');
      expect(Object.keys(plan.audit).sort()).toEqual([
        'action',
        'actorId',
        'targetId',
        'targetType',
      ]);
    },
  );

  it.each([
    [true, AuditAction.REACTIVATE],
    [false, AuditAction.DEACTIVATE],
  ] as const)('rejects repeated provider operations', (active, action) => {
    expect(() =>
      planProviderStatusTransition(actorId, provider(), active, action),
    ).toThrow(ConflictException);
  });

  it.each([undefined, null, 'active', 'false', 0, {}])(
    'rejects non-boolean trusted state',
    (state) => {
      expect(() =>
        planProviderStatusTransition(
          actorId,
          provider(),
          state,
          AuditAction.DEACTIVATE,
        ),
      ).toThrow(BadRequestException);
    },
  );

  it.each(['suspend', 'delete', undefined])(
    'does not confuse account and provider actions',
    (action) => {
      expect(() =>
        planProviderStatusTransition(actorId, provider(), true, action),
      ).toThrow(BadRequestException);
    },
  );
});

describe('ACC-15 blocked operations and authorization assumptions', () => {
  it.each(['deactivateProvider', 'reactivateProvider'] as const)(
    '%s validates actor and stops at missing owner lookup without reading moderators',
    async (method) => {
      const { service, users } = setup();
      await expect(service[method](actorId, provider())).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(users.findById.mock.calls).toEqual([[actorId]]);
      expect(users.lockAccount).not.toHaveBeenCalled();
    },
  );

  it.each([
    {},
    { providerType: 'flight', providerId: targetId },
    { providerType: 'airline', providerId: 'invalid' },
    { ...provider(), targetId },
    { ...provider(), active: true },
    { ...provider(), currentActive: true },
    { ...provider(), status: 'inactive' },
    { ...provider(), actorId },
    { providerType: ['hotel', 'airline'], providerId: targetId },
    { providerType: 'hotel', providerId: [targetId] },
  ])(
    'rejects invalid provider targets and client-supplied state before lookup',
    async (input) => {
      const { service, users } = setup();
      await expect(
        service.deactivateProvider(actorId, input),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(users.findById).not.toHaveBeenCalled();
    },
  );

  it.each([null, undefined, 'invalid', {}, [actorId]])(
    'rejects invalid actor context before all reads',
    async (actor) => {
      const { service, users } = setup();
      await expect(
        service.suspendModerator(actor, { targetId }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.deactivateProvider(actor, provider()),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(users.findById).not.toHaveBeenCalled();
    },
  );

  it.each([
    null,
    { role: UserRole.TRAVELER, status: UserStatus.ACTIVE },
    { role: UserRole.MODERATOR, status: UserStatus.ACTIVE },
    { role: UserRole.ADMIN, status: UserStatus.SUSPENDED },
    { role: UserRole.ADMIN, status: UserStatus.DELETED },
  ])(
    'rejects unauthorized/inactive actors for both operation types',
    async (actor) => {
      const { service, users } = setup();
      users.findById.mockResolvedValue(actor);
      await expect(
        service.suspendModerator(actorId, { targetId }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.deactivateProvider(actorId, provider()),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(users.findById.mock.calls).toEqual([[actorId], [actorId]]);
    },
  );

  it('propagates account read failures without fallback writes', async () => {
    const { service, users } = setup();
    users.findById.mockRejectedValueOnce(new Error('simulated read failure'));
    await expect(
      service.suspendModerator(actorId, { targetId }),
    ).rejects.toThrow('simulated read failure');
    expect(users.lockAccount).not.toHaveBeenCalled();
  });

  it('generates Swagger models offline while exposing no HTTP routes', async () => {
    const { users } = setup();
    const module = await Test.createTestingModule({ imports: [AdminModule] })
      .overrideProvider(UsersService)
      .useValue(users)
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .compile();
    try {
      expect(module.get(ModeratorProviderStatusService)).toBeInstanceOf(
        ModeratorProviderStatusService,
      );
      const app = module.createNestApplication();
      try {
        const document = SwaggerModule.createDocument(
          app,
          new DocumentBuilder()
            .setTitle('ACC-15 offline')
            .setVersion('1')
            .build(),
          {
            extraModels: [
              ModeratorTargetDto,
              ProviderTargetDto,
              ModeratorStatusResponseDto,
              ProviderStatusResponseDto,
            ],
          },
        );
        expect(document.paths).toEqual({});
        const response =
          document.components?.schemas?.ProviderStatusResponseDto;
        if (!response || !('properties' in response))
          throw new Error('Missing response model');
        expect(Object.keys(response.properties ?? {}).sort()).toEqual([
          'active',
          'providerId',
          'providerType',
        ]);
        expect(JSON.stringify(document.components?.schemas)).not.toContain(
          'passwordHash',
        );
      } finally {
        await app.close();
      }
    } finally {
      await module.close();
    }
  });
});
