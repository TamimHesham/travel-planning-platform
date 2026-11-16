import { BadRequestException } from '@nestjs/common';
import { AdminService } from './admin.service';
import { UsersService } from '../users/users.service';
import { UserRole, UserStatus } from '../users/schemas/user.schema';

function setup() {
  const users = {
    findAllUsers: jest.fn().mockResolvedValue({
      data: [
        {
          id: 'legacy',
          firstName: 'Amina',
          lastName: 'Hassan',
          email: 'a@example.test',
          role: UserRole.MODERATOR,
          status: UserStatus.DELETED,
          passwordHash: 'private-hash',
          refreshTokenHash: 'private-token',
          phoneNumber: 'private-phone',
          arbitrarySecret: 'private-secret',
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    }),
  };
  return { users, service: new AdminService(users as unknown as UsersService) };
}

describe('ACC-14 owner delegation', () => {
  it('uses the existing owner query with a fixed page size', async () => {
    const { users, service } = setup();
    await service.listAccounts({
      page: '2',
      search: '  Amina  ',
      role: UserRole.HOTEL_MODERATOR,
      status: UserStatus.SUSPENDED,
    });
    expect(users.findAllUsers).toHaveBeenCalledWith(
      2,
      10,
      'Amina',
      UserRole.HOTEL_MODERATOR,
      UserStatus.SUSPENDED,
    );
    expect(users.findAllUsers).toHaveBeenCalledTimes(1);
  });

  it('allowlists the existing HTTP contract even if the owner returns extra fields', async () => {
    const { service } = setup();
    const result = await service.listAccounts();
    expect(result).toEqual({
      data: [
        {
          id: 'legacy',
          firstName: 'Amina',
          lastName: 'Hassan',
          email: 'a@example.test',
          role: UserRole.MODERATOR,
          status: UserStatus.DELETED,
          assignedProviderId: null,
          createdAt: undefined,
          updatedAt: undefined,
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    expect(JSON.stringify(result)).not.toContain('private-');
    expect(JSON.parse(JSON.stringify(result)).data[0]).not.toHaveProperty(
      'createdAt',
    );
  });

  it.each([
    null,
    [],
    'bad',
    { page: null },
    { page: true },
    { page: [1] },
    { search: null },
    { search: 12 },
    { role: null },
    { status: null },
    { page: 0 },
    { page: -1 },
    { page: 1.5 },
    { page: '1e2' },
    { page: Number.MAX_SAFE_INTEGER },
    { role: 'unknown' },
    { status: 'unknown' },
    { search: 'a'.repeat(101) },
    { limit: 20 },
    { sort: 'passwordHash' },
    { $where: 'bad' },
  ])('rejects invalid internal input before querying: %p', async (input) => {
    const { service, users } = setup();
    await expect(service.listAccounts(input)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(users.findAllUsers).not.toHaveBeenCalled();
  });

  it('keeps the default page for an undefined optional page', async () => {
    const { service, users } = setup();
    await service.listAccounts({ page: undefined });
    expect(users.findAllUsers).toHaveBeenCalledWith(
      1,
      10,
      undefined,
      undefined,
      undefined,
    );
  });

  it('propagates owner failures without reporting an empty success', async () => {
    const { service, users } = setup();
    users.findAllUsers.mockRejectedValueOnce(new Error('owner unavailable'));
    await expect(service.listAccounts()).rejects.toThrow('owner unavailable');
  });
});
