import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { instanceToPlain, plainToInstance } from 'class-transformer';
import { UsersService } from '../users/users.service';
import { User, UserRole } from '../users/schemas/user.schema';
import { AdminPlanningTestModule as AdminModule } from '../../test/helpers/admin-planning-test.module';
import {
  CreateModeratorDto,
  CreatedModeratorResponseDto,
  ModeratorProviderType,
} from './dto/pending-create-moderator.dto';
import { ModeratorCreationService } from './moderator-creation.service';

// Synthetic test input only; never reads credentials from configuration.
const valid = () => ({
  firstName: '  Amina  ',
  lastName: '  Hassan  ',
  email: '  AMINA@EXAMPLE.TEST  ',
  password: 'Temporary123',
  role: UserRole.MODERATOR,
  providerType: ModeratorProviderType.AIRLINE,
  providerId: '507f1f77bcf86cd799439011',
});

function setup() {
  const users = {
    findByEmail: jest.fn().mockResolvedValue(null),
    createUser: jest.fn(),
    findByEmailWithPassword: jest.fn(),
  };
  const service = new ModeratorCreationService(
    users as unknown as UsersService,
  );
  return { service, users };
}

describe('ACC-13 moderator creation boundary (offline, persistence blocked)', () => {
  it.each(Object.values(ModeratorProviderType))(
    'validates one %s assignment but never persists or claims success',
    async (providerType) => {
      const { service, users } = setup();
      await expect(
        service.createModerator({ ...valid(), providerType }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(users.findByEmail).toHaveBeenCalledWith('amina@example.test');
      expect(users.createUser).not.toHaveBeenCalled();
      expect(users.findByEmailWithPassword).not.toHaveBeenCalled();
    },
  );

  it('normalizes names/email but never trims or returns the temporary password', () => {
    const input = { ...valid(), password: '  Temporary123  ' };
    const dto = plainToInstance(CreateModeratorDto, input);
    expect(dto.firstName).toBe('Amina');
    expect(dto.lastName).toBe('Hassan');
    expect(dto.email).toBe('amina@example.test');
    expect(dto.password).toBe(input.password);
    expect(instanceToPlain(dto)).not.toHaveProperty('password');
    expect(input.email).toBe('  AMINA@EXAMPLE.TEST  ');
  });

  it('rejects duplicate email via the existing user interface without creating anything', async () => {
    const { service, users } = setup();
    users.findByEmail.mockResolvedValueOnce({ _id: 'existing-account' });
    await expect(service.createModerator(valid())).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(users.findByEmail).toHaveBeenCalledWith('amina@example.test');
    expect(users.createUser).not.toHaveBeenCalled();
  });

  it.each([
    ['firstName', ''],
    ['firstName', '   '],
    ['firstName', 'a'.repeat(51)],
    ['firstName', 123],
    ['lastName', ''],
    ['lastName', '   '],
    ['lastName', 'a'.repeat(51)],
    ['email', 'invalid'],
    ['email', ''],
    ['email', null],
    ['password', 'short1'],
    ['password', 'abcdefgh'],
    ['password', '12345678'],
    ['password', 'a1'.repeat(65)],
    ['password', null],
    ['password', {}],
    ['role', UserRole.ADMIN],
    ['role', UserRole.TRAVELER],
    ['role', 'airline_moderator'],
    ['providerType', 'both'],
    ['providerType', ['airline', 'hotel']],
    ['providerType', null],
    ['providerId', 'invalid'],
    ['providerId', ['507f1f77bcf86cd799439011']],
    ['providerId', null],
  ])('rejects invalid %s before querying accounts', async (field, value) => {
    const { service, users } = setup();
    await expect(
      service.createModerator({ ...valid(), [field]: value }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.findByEmail).not.toHaveBeenCalled();
    expect(users.createUser).not.toHaveBeenCalled();
  });

  it.each([
    'firstName',
    'lastName',
    'email',
    'password',
    'role',
    'providerType',
    'providerId',
  ])('requires %s', async (field) => {
    const { service, users } = setup();
    const input: Record<string, unknown> = valid();
    delete input[field];
    await expect(service.createModerator(input)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(users.findByEmail).not.toHaveBeenCalled();
  });

  it.each([null, [], 'invalid', {}])(
    'rejects invalid root input',
    async (input) => {
      const { service, users } = setup();
      await expect(service.createModerator(input)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(users.findByEmail).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      airlineId: '507f1f77bcf86cd799439011',
      hotelId: '507f1f77bcf86cd799439012',
    },
    { providerIds: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'] },
    { passwordHash: 'client-provided-hash' },
    { mustChangePassword: false },
    { status: 'active' },
    { acceptTerms: true },
  ])(
    'rejects extra assignment/account fields instead of mass assigning them',
    async (extra) => {
      const { service, users } = setup();
      await expect(
        service.createModerator({ ...valid(), ...extra }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(users.findByEmail).not.toHaveBeenCalled();
      expect(users.createUser).not.toHaveBeenCalled();
    },
  );

  it('keeps temporary passwords and raw DTOs out of validation/conflict/blocked errors', async () => {
    const { service, users } = setup();
    const password = valid().password;
    const inputs = [{ ...valid(), providerId: 'invalid' }, valid(), valid()];
    users.findByEmail
      .mockResolvedValueOnce({ _id: 'existing' })
      .mockResolvedValueOnce(null);
    for (const input of inputs) {
      try {
        await service.createModerator(input);
        throw new Error('Expected rejection');
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        const serialized = JSON.stringify(error);
        expect(serialized).not.toContain(password);
        expect(serialized).not.toContain('AMINA@EXAMPLE.TEST');
        expect(serialized).not.toContain('target');
      }
    }
  });

  it('propagates lookup failure without falling back to ordinary user creation', async () => {
    const { service, users } = setup();
    users.findByEmail.mockRejectedValueOnce(
      new Error('simulated lookup failure'),
    );
    await expect(service.createModerator(valid())).rejects.toThrow(
      'simulated lookup failure',
    );
    expect(users.createUser).not.toHaveBeenCalled();
  });

  it('compiles with mocked owner interfaces and documents models without exposing any route', async () => {
    const { users } = setup();
    const module = await Test.createTestingModule({ imports: [AdminModule] })
      .overrideProvider(UsersService)
      .useValue(users)
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .compile();
    try {
      expect(module.get(ModeratorCreationService)).toBeInstanceOf(
        ModeratorCreationService,
      );
      const app = module.createNestApplication();
      try {
        const document = SwaggerModule.createDocument(
          app,
          new DocumentBuilder()
            .setTitle('ACC-13 offline')
            .setVersion('1')
            .build(),
          { extraModels: [CreateModeratorDto, CreatedModeratorResponseDto] },
        );
        expect(document.paths).toEqual({});
        const request = document.components?.schemas?.CreateModeratorDto;
        const response =
          document.components?.schemas?.CreatedModeratorResponseDto;
        expect(request).toEqual(
          expect.objectContaining({
            properties: expect.objectContaining({
              password: expect.objectContaining({
                writeOnly: true,
                format: 'password',
              }),
              providerType: expect.objectContaining({
                enum: ['airline', 'hotel'],
              }),
              role: expect.objectContaining({ enum: ['moderator'] }),
            }),
          }),
        );
        if (!response || !('properties' in response))
          throw new Error('Missing response schema');
        expect(Object.keys(response.properties ?? {}).sort()).toEqual([
          'email',
          'id',
          'mustChangePassword',
          'name',
          'providerId',
          'providerType',
          'role',
        ]);
      } finally {
        await app.close();
      }
    } finally {
      await module.close();
    }
  });
});
