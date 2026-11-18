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
import { RegisteredUserStatusService } from './registered-user-status.service';
import {
  RegisteredUserStatusResponseDto,
  RegisteredUserTargetDto,
} from './dto/registered-user-status.dto';

const actorId = '507f1f77bcf86cd799439011';
const targetId = '507f1f77bcf86cd799439012';

function setup(status = UserStatus.ACTIVE) {
  const actor = { role: UserRole.ADMIN, status: UserStatus.ACTIVE };
  const target = { role: UserRole.TRAVELER, status };
  const users = {
    findById: jest
      .fn()
      .mockImplementation(async (id: string) =>
        id === actorId ? actor : target,
      ),
    createUser: jest.fn(),
    lockAccount: jest.fn(),
    resetFailedLoginAttempts: jest.fn(),
    recordFailedLogin: jest.fn(),
  };
  const service = new RegisteredUserStatusService(
    users as unknown as UsersService,
  );
  return { service, users, actor, target };
}

describe('ACC-16 registered-user status planning (offline, writes blocked)', () => {
  it.each([
    [AuditAction.SUSPEND, UserStatus.ACTIVE, UserStatus.SUSPENDED],
    [AuditAction.REACTIVATE, UserStatus.SUSPENDED, UserStatus.ACTIVE],
  ] as const)(
    'plans %s with a compatible GEN-07 payload but does not change account state',
    async (action, previousStatus, nextStatus) => {
      const { service, users, actor, target } = setup(previousStatus);
      Object.freeze(actor);
      Object.freeze(target);
      const plan = await service.prepareUserStatusChange(
        actorId,
        { targetId },
        action,
      );
      expect(plan).toEqual({
        targetId,
        previousStatus,
        nextStatus,
        audit: { actorId, targetId, action, targetType: AuditTargetType.USER },
      });
      expect(
        validateSync(plainToInstance(RecordAuditLogDto, plan.audit)),
      ).toHaveLength(0);
      expect(users.findById.mock.calls).toEqual([[actorId], [targetId]]);
      expect(target.status).toBe(previousStatus);
      expect(Object.keys(plan.audit).sort()).toEqual([
        'action',
        'actorId',
        'targetId',
        'targetType',
      ]);
      expect(users.lockAccount).not.toHaveBeenCalled();
      expect(users.resetFailedLoginAttempts).not.toHaveBeenCalled();
      expect(users.recordFailedLogin).not.toHaveBeenCalled();
      expect(users.createUser).not.toHaveBeenCalled();
    },
  );

  it.each(['suspendUser', 'reactivateUser'] as const)(
    '%s fails closed before persistence/audit success',
    async (method) => {
      const initial =
        method === 'suspendUser' ? UserStatus.ACTIVE : UserStatus.SUSPENDED;
      const { service, users, target } = setup(initial);
      await expect(
        service[method](actorId, { targetId }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(target.status).toBe(initial);
      expect(users.lockAccount).not.toHaveBeenCalled();
      expect(users.resetFailedLoginAttempts).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, null, '', 'invalid', [], { actorId }])(
    'rejects missing/invalid actor context before lookups',
    async (id) => {
      const { service, users } = setup();
      await expect(
        service.prepareUserStatusChange(id, { targetId }, AuditAction.SUSPEND),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(users.findById).not.toHaveBeenCalled();
    },
  );

  it.each([
    null,
    [],
    {},
    { targetId: 'invalid' },
    { targetId: null },
    { targetId: [targetId] },
    { targetId, actorId },
    { targetId, status: UserStatus.SUSPENDED },
    { targetId, reason: 'optional in neither workbook nor DTO' },
    { targetId, createdAt: '2026-11-13T00:00:00Z' },
    { targetId, $set: { status: 'suspended' } },
  ])('rejects malformed/extra target input before lookups', async (input) => {
    const { service, users } = setup();
    await expect(
      service.prepareUserStatusChange(actorId, input, AuditAction.SUSPEND),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.findById).not.toHaveBeenCalled();
  });

  it.each([undefined, 'delete', 'deactivate', 'hide'])(
    'rejects operations outside ACC-16',
    async (action) => {
      const { service, users } = setup();
      await expect(
        service.prepareUserStatusChange(actorId, { targetId }, action),
      ).rejects.toBeInstanceOf(BadRequestException);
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
    'rejects non-admin/inactive/nonexistent actors before reading target data',
    async (actor) => {
      const { service, users } = setup();
      users.findById.mockResolvedValueOnce(actor);
      await expect(
        service.prepareUserStatusChange(
          actorId,
          { targetId },
          AuditAction.SUSPEND,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(users.findById).toHaveBeenCalledTimes(1);
    },
  );

  it('reports a nonexistent target', async () => {
    const { service, users } = setup();
    users.findById
      .mockResolvedValueOnce({
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      })
      .mockResolvedValueOnce(null);
    await expect(
      service.suspendUser(actorId, { targetId }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([UserRole.ADMIN, UserRole.MODERATOR])(
    'rejects %s targets rather than performing another requirement',
    async (role) => {
      const { service, target } = setup();
      target.role = role;
      await expect(
        service.suspendUser(actorId, { targetId }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it('rejects administrator self-suspension through registered-user operations', async () => {
    const { service } = setup();
    await expect(
      service.suspendUser(actorId, { targetId: actorId }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each([AuditAction.SUSPEND, AuditAction.REACTIVATE])(
    'rejects deleted targets for %s',
    async (action) => {
      const { service } = setup(UserStatus.DELETED);
      await expect(
        service.prepareUserStatusChange(actorId, { targetId }, action),
      ).rejects.toBeInstanceOf(ConflictException);
    },
  );

  it.each([
    [AuditAction.SUSPEND, UserStatus.SUSPENDED],
    [AuditAction.REACTIVATE, UserStatus.ACTIVE],
  ] as const)('rejects repeated %s as a conflict', async (action, status) => {
    const { service } = setup(status);
    await expect(
      service.prepareUserStatusChange(actorId, { targetId }, action),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rechecks current target state on each request rather than reusing an old plan', async () => {
    const { service, target } = setup();
    await service.prepareUserStatusChange(
      actorId,
      { targetId },
      AuditAction.SUSPEND,
    );
    target.status = UserStatus.SUSPENDED; // Simulate a separate owner-controlled change.
    await expect(
      service.prepareUserStatusChange(
        actorId,
        { targetId },
        AuditAction.SUSPEND,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      (
        await service.prepareUserStatusChange(
          actorId,
          { targetId },
          AuditAction.REACTIVATE,
        )
      ).nextStatus,
    ).toBe(UserStatus.ACTIVE);
  });

  it.each([1, 2])(
    'propagates failed account read %s without success',
    async (step) => {
      const { service, users, actor } = setup();
      if (step === 2) users.findById.mockResolvedValueOnce(actor);
      users.findById.mockRejectedValueOnce(
        new Error('simulated lookup failure'),
      );
      await expect(service.suspendUser(actorId, { targetId })).rejects.toThrow(
        'simulated lookup failure',
      );
    },
  );

  it('compiles with mock owner interfaces and documents safe DTOs with zero exposed paths', async () => {
    const { users } = setup();
    const module = await Test.createTestingModule({ imports: [AdminModule] })
      .overrideProvider(UsersService)
      .useValue(users)
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .compile();
    try {
      expect(module.get(RegisteredUserStatusService)).toBeInstanceOf(
        RegisteredUserStatusService,
      );
      const app = module.createNestApplication();
      try {
        const document = SwaggerModule.createDocument(
          app,
          new DocumentBuilder()
            .setTitle('ACC-16 offline')
            .setVersion('1')
            .build(),
          {
            extraModels: [
              RegisteredUserTargetDto,
              RegisteredUserStatusResponseDto,
            ],
          },
        );
        expect(document.paths).toEqual({});
        const response =
          document.components?.schemas?.RegisteredUserStatusResponseDto;
        if (!response || !('properties' in response))
          throw new Error('Missing response schema');
        expect(Object.keys(response.properties ?? {}).sort()).toEqual([
          'id',
          'status',
        ]);
        expect(response.properties?.status).toEqual(
          expect.objectContaining({ enum: ['active', 'suspended'] }),
        );
      } finally {
        await app.close();
      }
    } finally {
      await module.close();
    }
  });
});
