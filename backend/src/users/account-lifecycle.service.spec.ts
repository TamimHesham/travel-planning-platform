import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { AccountLifecycleService } from './account-lifecycle.service';
import { UserRole, UserStatus } from './schemas/user.schema';

const id = new Types.ObjectId().toString();
function setup() {
  const account: any = {
    _id: new Types.ObjectId(id),
    role: UserRole.TRAVELER,
    status: UserStatus.ACTIVE,
  };
  const writes: any[] = [];
  let flight: any = null;
  let hotel: any = null;
  const session = {
    withTransaction: async (fn: any) => {
      try {
        return await fn();
      } catch (e) {
        writes.length = 0;
        throw e;
      }
    },
    endSession: jest.fn<any>(),
  };
  const connection: any = {
    startSession: async () => session,
    collection: (name: string) => ({
      findOneAndUpdate: jest
        .fn<any>()
        .mockImplementation(async (filter: any) =>
          account &&
          filter.role === account.role &&
          filter.status === account.status
            ? account
            : null,
        ),
      findOne: async () => (name === 'flightbookings' ? flight : hotel),
      updateOne: async (filter: any, update: any, options: any) => {
        writes.push({ name, filter, update, options });
        return { modifiedCount: 1 };
      },
      updateMany: async (filter: any, update: any, options: any) => {
        writes.push({ name, filter, update, options });
        return { modifiedCount: 1 };
      },
    }),
  };
  return {
    service: new AccountLifecycleService(connection),
    account,
    writes,
    session,
    setFlight: (v: any) => (flight = v),
    setHotel: (v: any) => (hotel = v),
  };
}

describe('ACC-12 account lifecycle integration', () => {
  it('requires explicit confirmation before starting a transaction', async () => {
    const s = setup();
    await expect(s.service.deactivate(id, false)).rejects.toThrow(
      'confirmation',
    );
    expect(s.session.endSession).not.toHaveBeenCalled();
  });
  for (const type of ['flight', 'hotel'])
    it(`blocks upcoming confirmed ${type} bookings without changing content`, async () => {
      const s = setup();
      if (type === 'flight') s.setFlight({ _id: 'booking' });
      else s.setHotel({ _id: 'booking' });
      await expect(s.service.deactivate(id, true)).rejects.toThrow(
        'confirmed bookings',
      );
      expect(s.writes).toEqual([]);
      expect(s.session.endSession).toHaveBeenCalledTimes(1);
    });
  it('deactivates the account, revokes sessions, and hides only its owned content in one transaction', async () => {
    const s = setup();
    await expect(s.service.deactivate(id, true)).resolves.toEqual({
      message: 'Account deactivated successfully',
    });
    expect(s.writes.map((w) => w.name)).toEqual([
      'users',
      'posts',
      'itineraries',
    ]);
    expect(s.writes[0].update.$set.status).toBe('deleted');
    expect(s.writes[0].update.$inc.tokenVersion).toBe(1);
    expect(s.writes[0].update.$unset.refreshTokenHash).toBe('');
    expect(String(s.writes[1].filter.author)).toBe(id);
    expect(s.writes[1].update.$set.isHidden).toBe(true);
    expect(String(s.writes[2].filter.ownerId)).toBe(id);
    expect(s.writes[2].update.$set.isPublic).toBe(false);
    expect(s.writes.every((w) => w.options.session === s.session)).toBe(true);
  });
  for (const role of [
    UserRole.ADMIN,
    UserRole.HOTEL_MODERATOR,
    UserRole.AIRLINE_MODERATOR,
  ])
    it(`prevents ${role} self-deactivation`, async () => {
      const s = setup();
      s.account.role = role;
      await expect(s.service.deactivate(id, true)).rejects.toThrow(
        'registered user',
      );
      expect(s.writes).toEqual([]);
    });
});
