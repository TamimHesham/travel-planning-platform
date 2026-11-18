import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Connection } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { UsersService } from '../users/users.service';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import { AuditAction, AuditTargetType } from '../audit-logs/dto/audit-log.dto';
import { AdminPlanningTestModule } from '../../test/helpers/admin-planning-test.module';
import { AdminPasswordResetService } from './admin-password-reset.service';
import {
  AdminPasswordResetDto,
  AdminPasswordResetResponseDto,
} from './dto/admin-password-reset.dto';

const actorId = '507f1f77bcf86cd799439011';
const targetId = '507f1f77bcf86cd799439012';
const eligibleRoles = [
  UserRole.TRAVELER,
  UserRole.MODERATOR,
  UserRole.HOTEL_MODERATOR,
  UserRole.AIRLINE_MODERATOR,
];
function setup(role = UserRole.TRAVELER, status = UserStatus.ACTIVE) {
  const actor = { role: UserRole.ADMIN, status: UserStatus.ACTIVE };
  const target = {
    role,
    status,
    passwordHash: 'private-existing-hash',
    refreshTokenHash: 'private-token',
  };
  const ownerResult = {
    message: 'Password reset successfully',
    userId: targetId,
    temporaryPassword: 'private-generated-password',
    mustChangePassword: true,
  };
  const users = {
    findById: jest.fn(async (id: string) => (id === actorId ? actor : target)),
    adminResetPassword: jest.fn().mockResolvedValue(ownerResult),
  };
  const query = {
    select: jest.fn().mockReturnThis(),
    session: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn(),
  };
  const model = {
    findById: jest.fn((id: string) => {
      query.exec.mockResolvedValue(id === actorId ? actor : target);
      return query;
    }),
  };
  const connection = { model: jest.fn().mockReturnValue(model) };
  const session = {
    inTransaction: jest.fn().mockReturnValue(true),
  } as unknown as ClientSession;
  const service = new AdminPasswordResetService(
    users as unknown as UsersService,
    connection as unknown as Connection,
  );
  return { service, users, actor, target, session, query, model, ownerResult };
}

describe('ACC-07a policy and owner delegation (offline)', () => {
  it.each(
    eligibleRoles.flatMap((role) =>
      [UserStatus.ACTIVE, UserStatus.SUSPENDED].map(
        (status) => [role, status] as const,
      ),
    ),
  )(
    'previews eligible %s/%s without generating a password or modifying state',
    async (role, status) => {
      const { service, users, target } = setup(role, status);
      Object.freeze(target);
      const plan = await service.preparePasswordReset(actorId, { targetId });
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
            role === UserRole.TRAVELER
              ? AuditTargetType.USER
              : AuditTargetType.MODERATOR,
        },
      });
      expect(JSON.stringify(plan)).not.toContain('private-');
      expect(users.adminResetPassword).not.toHaveBeenCalled();
    },
  );
  it.each(eligibleRoles)(
    'delegates real %s reset once with transactional role/status-only reads',
    async (role) => {
      const { service, users, session, model, query, ownerResult } =
        setup(role);
      const result = await service.resetPassword(
        actorId,
        { targetId },
        session,
      );
      expect(result).toBe(ownerResult);
      expect(users.adminResetPassword).toHaveBeenCalledTimes(1);
      expect(users.adminResetPassword).toHaveBeenCalledWith(targetId, session);
      expect(users.findById).not.toHaveBeenCalled();
      expect(model.findById.mock.calls).toEqual([[actorId], [targetId]]);
      expect(query.select).toHaveBeenCalledWith({ role: 1, status: 1 });
      expect(query.session).toHaveBeenCalledWith(session);
    },
  );
  it('requires an active caller-owned transaction for execution', async () => {
    const { service, users, session } = setup();
    await expect(
      service.resetPassword(actorId, { targetId }),
    ).rejects.toBeInstanceOf(BadRequestException);
    jest.mocked(session.inTransaction).mockReturnValue(false);
    await expect(
      service.resetPassword(actorId, { targetId }, session),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.adminResetPassword).not.toHaveBeenCalled();
  });
  it.each([
    null,
    [],
    {},
    { targetId: 'bad' },
    { targetId: null },
    { targetId: [targetId] },
    { targetId, actorId },
    { targetId, password: 'private-submitted-password' },
    { targetId, temporaryPassword: 'private-submitted-password' },
    { targetId, passwordHash: 'private-submitted-hash' },
    { targetId, status: 'active' },
    { targetId, mustChangePassword: false },
    { targetId, $set: {} },
  ])(
    'rejects malformed/credential-bearing input without reading accounts: %p',
    async (input) => {
      const { service, users } = setup();
      await expect(
        service.preparePasswordReset(actorId, input),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(users.findById).not.toHaveBeenCalled();
      expect(users.adminResetPassword).not.toHaveBeenCalled();
      try {
        await service.preparePasswordReset(actorId, input);
      } catch (error) {
        expect(JSON.stringify(error)).not.toContain('private-');
      }
    },
  );
  it.each([null, undefined, '', 'invalid', {}, [actorId]])(
    'rejects invalid administrator identity: %p',
    async (id) => {
      const { service, users } = setup();
      await expect(
        service.preparePasswordReset(id, { targetId }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(users.findById).not.toHaveBeenCalled();
    },
  );
  it.each([
    ...eligibleRoles.map((role) => ({ role, status: UserStatus.ACTIVE })),
    { role: UserRole.ADMIN, status: UserStatus.SUSPENDED },
    { role: UserRole.ADMIN, status: UserStatus.DELETED },
  ])('rejects non-admin/inactive actors: %p', async (actor) => {
    const { service, users } = setup();
    users.findById.mockResolvedValueOnce(actor);
    await expect(
      service.preparePasswordReset(actorId, { targetId }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(users.findById).toHaveBeenCalledTimes(1);
  });
  it('rejects absent actors and targets', async () => {
    const { service, users, actor } = setup();
    users.findById.mockResolvedValueOnce(null as never);
    await expect(
      service.preparePasswordReset(actorId, { targetId }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    users.findById
      .mockResolvedValueOnce(actor)
      .mockResolvedValueOnce(null as never);
    await expect(
      service.preparePasswordReset(actorId, { targetId }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
  it('rejects admin/self targets', async () => {
    const { service } = setup(UserRole.ADMIN);
    await expect(
      service.preparePasswordReset(actorId, { targetId }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.preparePasswordReset(actorId, { targetId: actorId }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('rejects unknown roles without delegating', async () => {
    const { service, target, users } = setup();
    target.role = 'unknown' as UserRole;
    await expect(
      service.preparePasswordReset(actorId, { targetId }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(users.adminResetPassword).not.toHaveBeenCalled();
  });
  it.each(eligibleRoles)('rejects deleted %s accounts', async (role) => {
    const { service } = setup(role, UserStatus.DELETED);
    await expect(
      service.preparePasswordReset(actorId, { targetId }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('revalidates current state rather than executing a prior preview', async () => {
    const { service, target, session, users } = setup();
    await service.preparePasswordReset(actorId, { targetId });
    target.status = UserStatus.DELETED;
    await expect(
      service.resetPassword(actorId, { targetId }, session),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(users.adminResetPassword).not.toHaveBeenCalled();
  });
  it('propagates owner failures to the controller transaction boundary', async () => {
    const { service, session, users } = setup();
    users.adminResetPassword.mockRejectedValueOnce(
      new Error('owner unavailable'),
    );
    await expect(
      service.resetPassword(actorId, { targetId }, session),
    ).rejects.toThrow('owner unavailable');
  });
  it('documents target-only input and the intended confidential handoff without password examples', async () => {
    const { users } = setup();
    const module = await Test.createTestingModule({
      imports: [AdminPlanningTestModule],
    })
      .overrideProvider(UsersService)
      .useValue(users)
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .compile();
    const app = module.createNestApplication();
    try {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
        { extraModels: [AdminPasswordResetDto, AdminPasswordResetResponseDto] },
      );
      expect(document.paths).toEqual({});
      const input = document.components?.schemas?.AdminPasswordResetDto;
      const response =
        document.components?.schemas?.AdminPasswordResetResponseDto;
      expect(input).toMatchObject({
        properties: { targetId: expect.anything() },
      });
      expect(input).not.toHaveProperty('properties.password');
      expect(response).toMatchObject({
        properties: {
          userId: expect.anything(),
          temporaryPassword: { format: 'password', readOnly: true },
          mustChangePassword: expect.anything(),
        },
      });
      expect(JSON.stringify(document)).not.toContain('example');
      expect(JSON.stringify(document)).not.toContain('private-');
    } finally {
      await app.close();
      await module.close();
    }
  });
});
