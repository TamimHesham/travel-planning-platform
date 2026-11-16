import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { UserRole, UserStatus } from './schemas/user.schema';

const userId = new Types.ObjectId().toString();
const providerId = new Types.ObjectId().toString();
function setup() {
  let saved: any;
  let update: any;
  let provider: any = { _id: new Types.ObjectId(providerId) };
  const existing: any = {
    role: UserRole.TRAVELER,
    status: UserStatus.SUSPENDED,
  };
  const model: any = class {
    _id = new Types.ObjectId();
    constructor(data: any) {
      Object.assign(this, data);
    }
    async save() {
      saved = this;
    }
  };
  model.findOne = () => ({ session: async () => null });
  model.findById = () => ({ session: async () => existing });
  model.findOneAndUpdate = async (_filter: any, data: any) => {
    update = data;
    return { id: userId };
  };
  const connection: any = {
    collection: () => ({ findOne: async () => provider }),
  };
  const service = new UsersService(connection, {} as any, model, {} as any);
  return {
    service,
    existing,
    getSaved: () => saved,
    getUpdate: () => update,
    missingProvider: () => (provider = null),
  };
}

describe('Task 1 account persistence integration', () => {
  it('rejects moderator creation for a provider that does not exist', async () => {
    const s = setup();
    s.missingProvider();
    await expect(
      s.service.createModerator({
        firstName: 'Test',
        lastName: 'Moderator',
        email: 'mod@example.test',
        role: UserRole.HOTEL_MODERATOR,
        assignedProviderId: providerId,
        temporaryPassword: 'Temporary9',
      }),
    ).rejects.toThrow('provider not found');
    expect(s.getSaved()).toBeUndefined();
  });
  for (const role of [UserRole.HOTEL_MODERATOR, UserRole.AIRLINE_MODERATOR])
    it(`stores a salted temporary password and one provider for ${role}`, async () => {
      const s = setup();
      const result = await s.service.createModerator({
        firstName: 'Test',
        lastName: 'Moderator',
        email: 'MOD@example.test',
        role,
        assignedProviderId: providerId,
        temporaryPassword: 'Temporary9',
      });
      const saved = s.getSaved();
      expect(await bcrypt.compare('Temporary9', saved.passwordHash)).toBe(true);
      expect(saved.passwordHash).not.toBe('Temporary9');
      expect(saved.mustChangePassword).toBe(true);
      expect(saved.assignedProviderId).toBe(providerId);
      if (role === UserRole.AIRLINE_MODERATOR)
        expect(String(saved.airlineId)).toBe(providerId);
      expect(JSON.stringify(result)).not.toMatch(/Temporary9|passwordHash/);
    });
  it('resets a suspended account without reactivating it and invalidates earlier credentials', async () => {
    const s = setup();
    await s.service.adminResetPassword(userId, undefined, 'ChosenTemporary9');
    const update = s.getUpdate();
    expect(
      await bcrypt.compare('ChosenTemporary9', update.$set.passwordHash),
    ).toBe(true);
    expect(update.$set.mustChangePassword).toBe(true);
    expect(update.$set.status).toBeUndefined();
    expect(update.$inc.tokenVersion).toBe(1);
    expect(update.$unset.refreshTokenHash).toBe('');
    expect(update.$unset.passwordResetTokenHash).toBe('');
  });
});
