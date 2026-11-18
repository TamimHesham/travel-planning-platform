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
import { instanceToPlain, plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UsersService } from '../users/users.service';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import {
  AuditAction,
  AuditTargetType,
  RecordAuditLogDto,
} from '../audit-logs/dto/audit-log.dto';
import { AuditLogSchema } from '../audit-logs/schemas/audit-log.schema';
import { AdminPlanningTestModule as AdminModule } from '../../test/helpers/admin-planning-test.module';
import { AdminPasswordResetService } from './admin-password-reset.service';
import {
  AdminPasswordResetDto,
  AdminPasswordResetResponseDto,
} from './dto/admin-password-reset.dto';

const actorId = '507f1f77bcf86cd799439011';
const targetId = '507f1f77bcf86cd799439012';
const request = () => ({ targetId, password: 'Synthetic123' });

function setup(role = UserRole.TRAVELER, status = UserStatus.ACTIVE) {
  const actor = { role: UserRole.ADMIN, status: UserStatus.ACTIVE };
  const target = {
    role,
    status,
    passwordHash: 'synthetic-existing-hash',
    refreshToken: 'synthetic-token',
  };
  const users = {
    findById: jest
      .fn()
      .mockImplementation(async (id: string) =>
        id === actorId ? actor : target,
      ),
    createUser: jest.fn(),
    findByEmailWithPassword: jest.fn(),
    lockAccount: jest.fn(),
    resetFailedLoginAttempts: jest.fn(),
  };
  return {
    service: new AdminPasswordResetService(users as unknown as UsersService),
    users,
    actor,
    target,
  };
}

describe('ACC-07a administrator-assisted password reset preparation (offline)', () => {
  it.each([
    [UserRole.TRAVELER, UserStatus.ACTIVE],
    [UserRole.TRAVELER, UserStatus.SUSPENDED],
    [UserRole.MODERATOR, UserStatus.ACTIVE],
    [UserRole.MODERATOR, UserStatus.SUSPENDED],
  ] as const)(
    'prepares eligible %s/%s without leaking credentials or changing account state',
    async (role, status) => {
      const { service, users, target } = setup(role, status);
      Object.freeze(target);
      const plan = await service.preparePasswordReset(actorId, request());
      expect(plan).toEqual({
        targetId,
        targetRole: role,
        currentStatus: status,
        requiresPasswordChange: true,
        audit: {
          actorId,
          targetId,
          action: AuditAction.RESET_PASSWORD,
          targetType:
            role === UserRole.MODERATOR
              ? AuditTargetType.MODERATOR
              : AuditTargetType.USER,
        },
      });
      expect(
        validateSync(plainToInstance(RecordAuditLogDto, plan.audit)),
      ).toHaveLength(0);
      const validators = AuditLogSchema.path('action').validators;
      expect(
        validators.some(
          (validator) =>
            validator.type === 'enum' &&
            typeof validator.validator === 'function' &&
            validator.validator.call({}, AuditAction.RESET_PASSWORD),
        ),
      ).toBe(true);
      expect(Object.keys(plan.audit).sort()).toEqual([
        'action',
        'actorId',
        'targetId',
        'targetType',
      ]);
      expect(JSON.stringify(plan)).not.toContain(request().password);
      expect(JSON.stringify(plan)).not.toContain(target.passwordHash);
      expect(JSON.stringify(plan)).not.toContain(target.refreshToken);
      expect(users.findById.mock.calls).toEqual([[actorId], [targetId]]);
      expect(target.status).toBe(status);
      expect(target.passwordHash).toBe('synthetic-existing-hash');
      expect(users.findByEmailWithPassword).not.toHaveBeenCalled();
    },
  );

  it('never returns success or calls account/password/lockout writes while persistence is blocked', async () => {
    const { service, users } = setup();
    await expect(
      service.resetPassword(actorId, request()),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(users.createUser).not.toHaveBeenCalled();
    expect(users.lockAccount).not.toHaveBeenCalled();
    expect(users.resetFailedLoginAttempts).not.toHaveBeenCalled();
  });

  it.each([
    'short1',
    'abcdefgh',
    '12345678',
    '',
    null,
    undefined,
    123,
    {},
    'a1'.repeat(65),
  ])('reuses owner password validation for invalid input', async (password) => {
    const { service, users } = setup();
    await expect(
      service.preparePasswordReset(actorId, { targetId, password }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.findById).not.toHaveBeenCalled();
  });

  it('accepts the owner minimum and does not trim passwords; serialization excludes them', async () => {
    const { service } = setup();
    await expect(
      service.preparePasswordReset(actorId, { targetId, password: 'abcde123' }),
    ).resolves.toHaveProperty('requiresPasswordChange', true);
    const input = { targetId, password: '  Synthetic123  ' };
    const dto = plainToInstance(AdminPasswordResetDto, input);
    expect(dto.password).toBe(input.password);
    expect(instanceToPlain(dto)).toEqual({ targetId });
  });

  it.each([
    null,
    [],
    {},
    { password: 'Synthetic123' },
    { ...request(), targetId: 'invalid' },
    { ...request(), targetId: null },
    { ...request(), targetId: [targetId] },
    { ...request(), actorId },
    { ...request(), passwordHash: 'injected' },
    { ...request(), status: 'active' },
    { ...request(), requiresPasswordChange: false },
    { ...request(), reason: 'extra' },
  ])(
    'rejects malformed or extra request fields before account reads',
    async (input) => {
      const { service, users } = setup();
      await expect(
        service.preparePasswordReset(actorId, input),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(users.findById).not.toHaveBeenCalled();
    },
  );

  it.each([null, undefined, 'invalid', {}, [actorId]])(
    'rejects invalid actor context',
    async (id) => {
      const { service, users } = setup();
      await expect(
        service.preparePasswordReset(id, request()),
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
    'rejects missing/inactive/non-admin actors before target reads',
    async (actor) => {
      const { service, users } = setup();
      users.findById.mockResolvedValueOnce(actor);
      await expect(
        service.preparePasswordReset(actorId, request()),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(users.findById).toHaveBeenCalledTimes(1);
    },
  );

  it('reports missing targets and rejects admin/self-reset via ACC-07a', async () => {
    const { service, users, actor } = setup();
    await expect(
      service.preparePasswordReset(actorId, {
        ...request(),
        targetId: actorId,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    users.findById.mockResolvedValueOnce(actor).mockResolvedValueOnce(null);
    await expect(
      service.preparePasswordReset(actorId, request()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([UserRole.TRAVELER, UserRole.MODERATOR])(
    'rejects deleted %s targets rather than reactivating them',
    async (role) => {
      const { service } = setup(role, UserStatus.DELETED);
      await expect(
        service.preparePasswordReset(actorId, request()),
      ).rejects.toBeInstanceOf(ConflictException);
    },
  );

  it('does not retain an input password between preparations', async () => {
    const { service } = setup();
    const first = await service.preparePasswordReset(actorId, request());
    const second = await service.preparePasswordReset(actorId, {
      targetId,
      password: 'Different456',
    });
    expect(first).toEqual(second);
    expect(JSON.stringify([first, second])).not.toContain('Different456');
  });

  it('excludes temporary passwords and existing account credentials from errors', async () => {
    const { service, users, actor, target } = setup();
    for (const scenario of ['validation', 'missing', 'blocked']) {
      if (scenario === 'missing')
        users.findById.mockResolvedValueOnce(actor).mockResolvedValueOnce(null);
      try {
        await service.resetPassword(
          actorId,
          scenario === 'validation'
            ? { ...request(), targetId: 'invalid' }
            : request(),
        );
        throw new Error('Expected rejection');
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        const serialized = JSON.stringify(error);
        expect(serialized).not.toContain(request().password);
        expect(serialized).not.toContain(target.passwordHash);
        expect(serialized).not.toContain(target.refreshToken);
      }
    }
  });

  it('propagates owner read failures without fallback account creation', async () => {
    const { service, users } = setup();
    users.findById.mockRejectedValueOnce(new Error('simulated lookup failure'));
    await expect(service.resetPassword(actorId, request())).rejects.toThrow(
      'simulated lookup failure',
    );
    expect(users.createUser).not.toHaveBeenCalled();
  });

  it('generates password-free response models and no examples/routes', async () => {
    const { users } = setup();
    const module = await Test.createTestingModule({ imports: [AdminModule] })
      .overrideProvider(UsersService)
      .useValue(users)
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .compile();
    try {
      expect(module.get(AdminPasswordResetService)).toBeInstanceOf(
        AdminPasswordResetService,
      );
      const app = module.createNestApplication();
      try {
        const document = SwaggerModule.createDocument(
          app,
          new DocumentBuilder()
            .setTitle('ACC-07a offline')
            .setVersion('1')
            .build(),
          {
            extraModels: [AdminPasswordResetDto, AdminPasswordResetResponseDto],
          },
        );
        expect(document.paths).toEqual({});
        const body = document.components?.schemas?.AdminPasswordResetDto;
        const response =
          document.components?.schemas?.AdminPasswordResetResponseDto;
        expect(body).toEqual(
          expect.objectContaining({
            properties: expect.objectContaining({
              password: expect.objectContaining({
                writeOnly: true,
                format: 'password',
              }),
            }),
          }),
        );
        if (!response || !('properties' in response))
          throw new Error('Missing response model');
        expect(Object.keys(response.properties ?? {}).sort()).toEqual([
          'requiresPasswordChange',
          'targetId',
        ]);
        expect(JSON.stringify(document)).not.toContain('example');
        expect(JSON.stringify(document)).not.toContain(request().password);
        expect(JSON.stringify(response)).not.toContain('passwordHash');
      } finally {
        await app.close();
      }
    } finally {
      await module.close();
    }
  });
});
