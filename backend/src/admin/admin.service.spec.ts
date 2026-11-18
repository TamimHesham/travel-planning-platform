import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Model, Types } from 'mongoose';
import { AdminService } from './admin.service';
import { AdminPlanningTestModule as AdminModule } from '../../test/helpers/admin-planning-test.module';
import { AdminController } from './admin.controller';
import {
  AccountListingPageDto,
  ListAccountsDto,
} from './dto/list-accounts.dto';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';

function setup() {
  const account = {
    _id: new Types.ObjectId('507f1f77bcf86cd799439011'),
    firstName: 'Amina',
    lastName: 'Hassan',
    email: 'amina@example.test',
    role: UserRole.TRAVELER,
    status: UserStatus.ACTIVE,
    createdAt: new Date('2026-11-12T10:00:00Z'),
    // Deliberately overbroad mock response tests the second response allowlist.
    passwordHash: 'dummy-hash',
    accessToken: 'dummy-token',
    refreshToken: 'dummy-refresh',
    failedLoginAttempts: 4,
    lockedUntil: new Date(),
    termsAccepted: true,
  };
  const query = {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([account]),
  };
  const count = { exec: jest.fn().mockResolvedValue(11) };
  const model = {
    find: jest.fn().mockReturnValue(query),
    countDocuments: jest.fn().mockReturnValue(count),
  };
  const service = new AdminService(model as unknown as Model<User>);
  return { service, model, query, count, account };
}

describe('ACC-14 administrative account listing (offline)', () => {
  it('lists all accounts with required fields and no implicit role/status exclusion', async () => {
    const { service, model, query, account } = setup();
    const result = await service.listAccounts();
    expect(model.find).toHaveBeenCalledWith({});
    expect(model.countDocuments).toHaveBeenCalledWith({});
    expect(query.select).toHaveBeenCalledWith({
      _id: 1,
      firstName: 1,
      lastName: 1,
      email: 1,
      role: 1,
      status: 1,
      createdAt: 1,
    });
    expect(result).toEqual({
      items: [
        {
          id: account._id.toString(),
          name: 'Amina Hassan',
          email: account.email,
          role: account.role,
          status: account.status,
          registrationDate: account.createdAt,
        },
      ],
      total: 11,
      page: 1,
      pageSize: 10,
      totalPages: 2,
    });
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.skip).toHaveBeenCalledWith(0);
    expect(query.limit).toHaveBeenCalledWith(10);
  });

  it('never returns credentials or unlisted fields even if the model ignores projection', async () => {
    const { service } = setup();
    const result = await service.listAccounts();
    expect(Object.keys(result.items[0]).sort()).toEqual([
      'email',
      'id',
      'name',
      'registrationDate',
      'role',
      'status',
    ]);
    expect(JSON.stringify(result)).not.toContain('dummy');
    expect(result.items[0]).not.toHaveProperty('failedLoginAttempts');
    expect(result.items[0]).not.toHaveProperty('lockedUntil');
  });

  it.each(Object.values(UserRole))(
    'uses the owner role enum for %s',
    async (role) => {
      const { service, model } = setup();
      await service.listAccounts({ role });
      expect(model.find).toHaveBeenCalledWith({ role });
    },
  );

  it.each(Object.values(UserStatus))(
    'includes the owner status %s when requested',
    async (status) => {
      const { service, model } = setup();
      await service.listAccounts({ status });
      expect(model.find).toHaveBeenCalledWith({ status });
    },
  );

  it('combines literal name/email search, role and status with identical count filters', async () => {
    const { service, model, query } = setup();
    await service.listAccounts({
      search: '  Amina Hassan  ',
      role: UserRole.TRAVELER,
      status: UserStatus.SUSPENDED,
      page: '2',
    });
    const filter = model.find.mock.calls[0][0];
    expect(filter).toEqual({
      role: UserRole.TRAVELER,
      status: UserStatus.SUSPENDED,
      $or: [
        { email: { $regex: 'Amina Hassan', $options: 'i' } },
        {
          $expr: {
            $regexMatch: {
              input: {
                $concat: [
                  { $ifNull: ['$firstName', ''] },
                  ' ',
                  { $ifNull: ['$lastName', ''] },
                ],
              },
              regex: 'Amina Hassan',
              options: 'i',
            },
          },
        },
      ],
    });
    expect(model.countDocuments).toHaveBeenCalledWith(filter);
    expect(query.skip).toHaveBeenCalledWith(10);
  });

  it.each([
    'amina@example.test',
    '.*',
    '(a+)+$',
    '[abc]',
    'a\\b',
    'x|y',
    'a?b',
    '${name}',
  ])('escapes search text literally: %s', async (search) => {
    const { service, model } = setup();
    await service.listAccounts({ search });
    const filter = model.find.mock.calls[0][0];
    const email = filter.$or[0].email;
    const name = filter.$or[1].$expr.$regexMatch;
    const regex = new RegExp(email.$regex, email.$options);
    expect(regex.test('prefix ' + search.toUpperCase() + ' suffix')).toBe(true);
    expect(regex.test('unrelated')).toBe(false);
    expect(name.regex).toBe(email.$regex);
    expect(name.options).toBe('i');
  });

  it.each(['', '   '])(
    'treats empty search as unrestricted: %p',
    async (search) => {
      const { service, model } = setup();
      await service.listAccounts({ search });
      expect(model.find).toHaveBeenCalledWith({});
    },
  );

  it.each([
    null,
    [],
    'invalid',
    { search: 123 },
    { search: {} },
    { search: ['a'] },
    { search: 'a'.repeat(201) },
    { role: 'unknown' },
    { status: 'unknown' },
    { role: { $ne: 'admin' } },
    { page: 0 },
    { page: -1 },
    { page: 1.5 },
    { page: 'bad' },
    { page: '' },
    { page: true },
    { page: [1] },
    { page: '1e2' },
    { page: Number.MAX_SAFE_INTEGER },
    { page: null },
    { search: null },
    { role: null },
    { status: null },
    { pageSize: 100 },
    { sort: 'passwordHash' },
    { $where: 'malicious' },
  ])(
    'rejects invalid/unknown input before database reads: %p',
    async (input) => {
      const { service, model } = setup();
      await expect(service.listAccounts(input)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(model.find).not.toHaveBeenCalled();
      expect(model.countDocuments).not.toHaveBeenCalled();
    },
  );

  it('returns empty/out-of-range pages without changing pagination rules', async () => {
    const { service, query, count } = setup();
    query.exec.mockResolvedValue([]);
    count.exec.mockResolvedValueOnce(0).mockResolvedValueOnce(11);
    expect(await service.listAccounts()).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 0,
    });
    expect(await service.listAccounts({ page: 3 })).toEqual({
      items: [],
      total: 11,
      page: 3,
      pageSize: 10,
      totalPages: 2,
    });
  });

  it('does not fabricate a registration date for legacy rows without createdAt', async () => {
    const { service, query, account } = setup();
    query.exec.mockResolvedValueOnce([{ ...account, createdAt: undefined }]);
    expect((await service.listAccounts()).items[0].registrationDate).toBeNull();
  });

  it('uses the default page if an optional query property is undefined', async () => {
    const { service, query } = setup();
    expect((await service.listAccounts({ page: undefined })).page).toBe(1);
    expect(query.skip).toHaveBeenCalledWith(0);
  });

  it.each(['listing', 'count'])(
    'propagates %s errors without claiming success',
    async (which) => {
      const { service, query, count } = setup();
      (which === 'listing' ? query : count).exec.mockRejectedValueOnce(
        new Error('simulated read failure'),
      );
      await expect(service.listAccounts()).rejects.toThrow(
        'simulated read failure',
      );
    },
  );

  it('compiles with only a mock of the existing User model and exposes no HTTP route', async () => {
    const { model } = setup();
    const module = await Test.createTestingModule({ imports: [AdminModule] })
      .overrideProvider(getModelToken(User.name))
      .useValue(model)
      .compile();
    try {
      expect(module.get(AdminService)).toBeInstanceOf(AdminService);
      expect(Object.getOwnPropertyNames(AdminController.prototype)).toEqual(
        expect.arrayContaining([
          'constructor',
          'getAllUsers',
          'suspendUser',
          'reactivateUser',
          'createModerator',
        ]),
      );
      expect(Object.getOwnPropertyNames(AdminService.prototype).sort()).toEqual(
        ['constructor', 'listAccounts'],
      );
      const app = module.createNestApplication();
      try {
        const document = SwaggerModule.createDocument(
          app,
          new DocumentBuilder()
            .setTitle('ACC-14 offline')
            .setVersion('1')
            .build(),
          { extraModels: [ListAccountsDto, AccountListingPageDto] },
        );
        expect(document.paths).toEqual({});
        expect(document.components?.schemas?.AccountListingItemDto).toEqual(
          expect.objectContaining({
            properties: expect.objectContaining({
              name: expect.anything(),
              email: expect.anything(),
              role: expect.anything(),
              status: expect.anything(),
              registrationDate: expect.anything(),
            }),
          }),
        );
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
