import { Reflector } from '@nestjs/core';
import { Types } from 'mongoose';
import { jest } from '@jest/globals';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtCookieAuthGuard } from './jwt-cookie-auth.guard';
import { BlogAuthGuard, OptionalBlogAuthGuard } from '../../blog/auth-bridge';
import { UserRole, UserStatus } from '../../users/schemas/user.schema';

function setup() {
  const user = {
    _id: new Types.ObjectId(),
    role: UserRole.TRAVELER,
    status: UserStatus.ACTIVE,
    tokenVersion: 2,
    mustChangePassword: false,
  };
  const users = {
    findById: jest.fn<any>().mockResolvedValue(user),
    updateLastActivity: jest.fn<any>().mockResolvedValue(true),
  };
  const jwt = {
    verifyAsync: jest
      .fn<any>()
      .mockResolvedValue({ sub: user._id.toString(), tokenVersion: 2 }),
  };
  const auth = new JwtAuthGuard(jwt as any, users as any, new Reflector());
  const request: any = { cookies: { access_token: 'cookie' } };
  const context: any = {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
  };
  return { user, users, jwt, auth, request, context };
}

describe('Shared session restrictions across booking and blog guards', () => {
  for (const [name, Guard] of [
    ['booking', JwtCookieAuthGuard],
    ['blog', BlogAuthGuard],
  ] as const) {
    it(`${name} accepts the verified principal`, async () => {
      const s = setup();
      await expect(new Guard(s.auth).canActivate(s.context)).resolves.toBe(
        true,
      );
      expect(s.request.user.userId).toBe(s.user._id.toString());
      if (name === 'booking')
        expect(s.request.user.id).toBe(s.request.user.userId);
    });
    it(`${name} rejects tokens revoked by password reset or logout`, async () => {
      const s = setup();
      s.user.tokenVersion = 3;
      await expect(new Guard(s.auth).canActivate(s.context)).rejects.toThrow(
        'Session expired',
      );
    });
    it(`${name} rejects suspended accounts`, async () => {
      const s = setup();
      s.user.status = UserStatus.SUSPENDED;
      await expect(new Guard(s.auth).canActivate(s.context)).rejects.toThrow(
        'Account is not active',
      );
    });
    it(`${name} blocks temporary-password accounts`, async () => {
      const s = setup();
      s.user.mustChangePassword = true;
      await expect(new Guard(s.auth).canActivate(s.context)).rejects.toThrow(
        'change your temporary password',
      );
      expect(s.users.updateLastActivity).not.toHaveBeenCalled();
    });
    it(`${name} rejects inactive sessions`, async () => {
      const s = setup();
      s.users.updateLastActivity.mockResolvedValue(false);
      await expect(new Guard(s.auth).canActivate(s.context)).rejects.toThrow(
        'inactivity',
      );
    });
    it(`${name} rejects requests with only an unverified user identity`, async () => {
      const s = setup();
      s.request.cookies = {};
      s.request.user = { id: s.user._id.toString() };
      await expect(new Guard(s.auth).canActivate(s.context)).rejects.toThrow(
        'Authentication required',
      );
    });
  }
  it('allows anonymous public blog reads without carrying an unverified identity', async () => {
    const s = setup();
    s.request.cookies = {};
    s.request.user = { id: 'untrusted' };
    await expect(
      new OptionalBlogAuthGuard(s.auth).canActivate(s.context),
    ).resolves.toBe(true);
    expect(s.request.user).toBeUndefined();
    expect(s.jwt.verifyAsync).not.toHaveBeenCalled();
  });
  it('authenticates optional signed-in blog reads, enabling owner access to drafts', async () => {
    const s = setup();
    await expect(
      new OptionalBlogAuthGuard(s.auth).canActivate(s.context),
    ).resolves.toBe(true);
    expect(s.request.user.userId).toBe(s.user._id.toString());
  });
});
