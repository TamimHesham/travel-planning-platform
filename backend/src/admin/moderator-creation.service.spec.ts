import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Connection, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { plainToInstance, instanceToPlain } from 'class-transformer';
import { UsersService } from '../users/users.service';
import { UserRole, UserStatus } from '../users/schemas/user.schema';
import { AirlinesService } from '../airlines/airlines.service';
import { CreateModeratorDto } from './dto/create-moderator.dto';
import { CreateModeratorDto as LegacyImportDto } from './dto/pending-create-moderator.dto';
import { ModeratorCreationService } from './moderator-creation.service';
const actorId = '507f1f77bcf86cd799439011';
const providerId = '507f1f77bcf86cd799439013';
const valid = () => ({
  firstName: '  Test  ',
  lastName: '  Moderator  ',
  email: '  TEST@EXAMPLE.TEST  ',
  role: UserRole.AIRLINE_MODERATOR,
  assignedProviderId: providerId,
  temporaryPassword: 'SyntheticTemporary123',
});
function setup() {
  const users = {
    createModerator: jest.fn().mockResolvedValue({
      message: 'Moderator created successfully',
      moderator: { id: 'new-id', role: UserRole.AIRLINE_MODERATOR },
    }),
  };
  const airlines = {
    findOne: jest
      .fn()
      .mockResolvedValue({ _id: new Types.ObjectId(providerId) }),
  };
  const actor = { role: UserRole.ADMIN, status: UserStatus.ACTIVE };
  const query = {
    select: jest.fn().mockReturnThis(),
    session: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(actor),
  };
  const connection = {
    model: jest
      .fn()
      .mockReturnValue({ findById: jest.fn().mockReturnValue(query) }),
  };
  const session = {
    inTransaction: jest.fn().mockReturnValue(true),
  } as unknown as ClientSession;
  const service = new ModeratorCreationService(
    users as unknown as UsersService,
    airlines as unknown as AirlinesService,
    connection as unknown as Connection,
  );
  return { service, users, airlines, actor, query, session };
}

describe('ACC-13 safe creation policy and owner delegation (offline)', () => {
  it('uses one canonical DTO including the old import path and excludes the submitted password on serialization', () => {
    expect(LegacyImportDto).toBe(CreateModeratorDto);
    const input = {
      ...valid(),
      temporaryPassword: '  SyntheticTemporary123  ',
    };
    const dto = plainToInstance(CreateModeratorDto, input);
    expect(dto).toMatchObject({
      firstName: 'Test',
      lastName: 'Moderator',
      email: 'test@example.test',
      temporaryPassword: input.temporaryPassword,
    });
    expect(instanceToPlain(dto)).not.toHaveProperty('temporaryPassword');
  });
  it('validates airline existence with the exported owner method and delegates account creation once', async () => {
    const { service, users, airlines, query, session } = setup();
    const result = await service.createModerator(
      { ...valid(), assignedProviderId: providerId.toUpperCase() },
      session,
      actorId,
    );
    expect(airlines.findOne).toHaveBeenCalledWith(providerId.toUpperCase());
    expect(users.createModerator).toHaveBeenCalledTimes(1);
    expect(users.createModerator).toHaveBeenCalledWith(
      expect.objectContaining({
        firstName: 'Test',
        email: 'test@example.test',
        role: UserRole.AIRLINE_MODERATOR,
        assignedProviderId: providerId,
      }),
      session,
    );
    expect(query.select).toHaveBeenCalledWith({ role: 1, status: 1 });
    expect(query.session).toHaveBeenCalledWith(session);
    expect(result).toEqual(await users.createModerator.mock.results[0].value);
  });
  it('delegates hotel provider validation and assignment to the account owner in the same transaction', async () => {
    const { service, users, airlines, session } = setup();
    await service.createModerator(
      { ...valid(), role: UserRole.HOTEL_MODERATOR },
      session,
      actorId,
    );
    expect(users.createModerator).toHaveBeenCalledWith(
      expect.objectContaining({
        role: UserRole.HOTEL_MODERATOR,
        assignedProviderId: providerId,
      }),
      session,
    );
    expect(airlines.findOne).not.toHaveBeenCalled();
  });
  it('rejects nonexistent/wrong-provider IDs through the airline lookup', async () => {
    const { service, users, airlines, session } = setup();
    airlines.findOne.mockRejectedValueOnce(
      new NotFoundException('Airline not found'),
    );
    await expect(
      service.createModerator(valid(), session, actorId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(users.createModerator).not.toHaveBeenCalled();
  });
  it('propagates the owner duplicate-email rejection', async () => {
    const { service, users, session } = setup();
    users.createModerator.mockRejectedValueOnce(
      new ConflictException('Email is already registered'),
    );
    await expect(
      service.createModerator(valid(), session, actorId),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('maps the duplicate-email race to a safe 409 without driver details', async () => {
    const { service, users, session } = setup();
    users.createModerator.mockRejectedValueOnce({
      code: 11000,
      message: 'private-hash-value',
      keyValue: { email: 'private-email' },
    });
    try {
      await service.createModerator(valid(), session, actorId);
      throw new Error('Expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictException);
      expect(JSON.stringify(error)).not.toContain('private-');
    }
  });
  it.each([
    ['firstName', ''],
    ['firstName', '   '],
    ['firstName', 'x'.repeat(51)],
    ['lastName', ''],
    ['lastName', null],
    ['email', 'invalid'],
    ['temporaryPassword', 'short1'],
    ['temporaryPassword', 'abcdefgh'],
    ['temporaryPassword', '12345678'],
    ['temporaryPassword', 'a1'.repeat(65)],
    ['temporaryPassword', null],
    ['role', UserRole.ADMIN],
    ['role', UserRole.TRAVELER],
    ['role', UserRole.MODERATOR],
    ['assignedProviderId', null],
    ['assignedProviderId', 'bad'],
    ['assignedProviderId', [providerId]],
  ])('rejects invalid %s before owner reads/writes', async (field, value) => {
    const { service, users, airlines, session, query } = setup();
    await expect(
      service.createModerator({ ...valid(), [field]: value }, session, actorId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.createModerator).not.toHaveBeenCalled();
    expect(airlines.findOne).not.toHaveBeenCalled();
    expect(query.exec).not.toHaveBeenCalled();
  });
  it.each([
    'firstName',
    'lastName',
    'email',
    'temporaryPassword',
    'role',
    'assignedProviderId',
  ])('requires %s', async (field) => {
    const { service, session } = setup();
    const input: Record<string, unknown> = valid();
    delete input[field];
    await expect(
      service.createModerator(input, session, actorId),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it.each([
    null,
    [],
    {},
    'invalid',
    { ...valid(), providerType: 'hotel' },
    { ...valid(), providerId },
    { ...valid(), providerIds: [providerId] },
    { ...valid(), airlineId: providerId, hotelId: actorId },
    { ...valid(), password: 'SyntheticTemporary123' },
    { ...valid(), mustChangePassword: false },
    { ...valid(), passwordHash: 'private-value' },
  ])('rejects malformed/extra provider/account input: %p', async (input) => {
    const { service, session, users } = setup();
    await expect(
      service.createModerator(input, session, actorId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.createModerator).not.toHaveBeenCalled();
  });
  it.each([
    UserRole.TRAVELER,
    UserRole.AIRLINE_MODERATOR,
    UserRole.HOTEL_MODERATOR,
    UserRole.MODERATOR,
  ])('rejects %s actor roles', async (role) => {
    const { service, session, actor, users } = setup();
    actor.role = role;
    await expect(
      service.createModerator(valid(), session, actorId),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(users.createModerator).not.toHaveBeenCalled();
  });
  it('requires an active transaction and administrator identity', async () => {
    const { service, session, users } = setup();
    await expect(
      service.createModerator(valid(), session, 'invalid'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.createModerator(valid(), undefined, actorId),
    ).rejects.toBeInstanceOf(BadRequestException);
    jest.mocked(session.inTransaction).mockReturnValue(false);
    await expect(
      service.createModerator(valid(), session, actorId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.createModerator).not.toHaveBeenCalled();
  });
});
