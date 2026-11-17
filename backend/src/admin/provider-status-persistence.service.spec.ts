import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { ProviderStatusPersistenceService } from './provider-status-persistence.service';

function setup() {
  const providerId = new Types.ObjectId().toString();
  const actorId = new Types.ObjectId().toString();
  const recipientId = new Types.ObjectId();
  let active = true;
  const updates: string[] = [];
  const notices: any[] = [];
  const record = jest.fn<any>().mockResolvedValue({});
  const session = {
    withTransaction: async (fn: any) => fn(),
    endSession: jest.fn<any>(),
  };
  const connection: any = {
    startSession: async () => session,
    collection: (name: string) => ({
      findOne: async () => ({
        _id: new Types.ObjectId(providerId),
        name: 'Provider',
        isActive: active,
      }),
      updateOne: async () => {
        updates.push(name);
        return { modifiedCount: 1 };
      },
      find: () => ({ toArray: async () => [{ _id: recipientId }] }),
      distinct: async () => [recipientId],
      insertMany: async (rows: any, options: any) => {
        notices.push(...rows);
        expect(options.session).toBe(session);
      },
    }),
  };
  return {
    service: new ProviderStatusPersistenceService(connection, {
      record,
    } as any),
    updates,
    notices,
    record,
    session,
    providerId,
    actorId,
    setActive: (v: boolean) => (active = v),
  };
}

describe('ACC-15 provider persistence', () => {
  for (const type of ['hotel', 'airline'])
    it(`deactivates a ${type} and notifies each affected user once without modifying bookings`, async () => {
      const s = setup();
      await s.service.setActive(s.actorId, type, s.providerId, false);
      expect(s.updates).toEqual([type === 'hotel' ? 'hotels' : 'airlines']);
      expect(s.notices).toHaveLength(1);
      expect(s.notices[0].message).toContain('confirmed bookings remain valid');
      expect(s.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: s.actorId,
          action: 'deactivate',
          targetType: type,
          targetId: s.providerId,
        }),
        s.session,
      );
      expect(s.session.endSession).toHaveBeenCalledTimes(1);
    });
  it('rejects repeated changes and invalid provider targets', async () => {
    const s = setup();
    await expect(
      s.service.setActive(s.actorId, 'hotel', s.providerId, true),
    ).rejects.toThrow('already');
    await expect(
      s.service.setActive(s.actorId, 'user', s.providerId, false),
    ).rejects.toThrow('Invalid provider');
    expect(s.updates).toEqual([]);
    expect(s.notices).toEqual([]);
    expect(s.record).not.toHaveBeenCalled();
  });
  it('reactivates a provider independently from moderator status', async () => {
    const s = setup();
    s.setActive(false);
    await expect(
      s.service.setActive(s.actorId, 'airline', s.providerId, true),
    ).resolves.toEqual({
      providerType: 'airline',
      providerId: s.providerId,
      isActive: true,
    });
    expect(s.updates).toEqual(['airlines']);
    expect(s.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'reactivate' }),
      s.session,
    );
  });
  it('propagates audit errors before notifications and always closes the transaction session', async () => {
    const s = setup();
    s.record.mockRejectedValueOnce(new Error('audit unavailable'));
    await expect(
      s.service.setActive(s.actorId, 'hotel', s.providerId, false),
    ).rejects.toThrow('audit unavailable');
    expect(s.notices).toEqual([]);
    expect(s.session.endSession).toHaveBeenCalledTimes(1);
  });
});
