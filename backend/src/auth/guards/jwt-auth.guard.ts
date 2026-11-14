import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  HttpException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { UsersService } from '../../users/users.service';
import { UserStatus, UserRole } from '../../users/schemas/user.schema';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = request.cookies?.access_token;

    if (!token || typeof token !== 'string') {
      throw new UnauthorizedException('Authentication required');
    }

    try {
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        tokenVersion: number;
      }>(token);

      if (!payload.sub || typeof payload.sub !== 'string') {
        throw new UnauthorizedException('Invalid token');
      }

      const user = await this.usersService.findById(payload.sub);

      if (!user || user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException('Account is not active');
      }

      if (
        typeof payload.tokenVersion !== 'number' ||
        payload.tokenVersion !== (user.tokenVersion ?? 0)
      ) {
        throw new UnauthorizedException(
          'Session expired. Please log in again.',
        );
      }

      if (user.mustChangePassword) {
        const allowed = this.reflector.getAllAndOverride<boolean>(
          'allowPasswordChange',
          [context.getHandler(), context.getClass()],
        );

        if (!allowed) {
          throw new ForbiddenException(
            'You must change your temporary password before continuing',
          );
        }
      }

      const activityUpdated =
        await this.usersService.updateLastActivity(
          user._id.toString(),
        );

      if (!activityUpdated) {
        throw new UnauthorizedException(
          'Session expired due to inactivity. Please log in again.',
        );
      }

      Object.assign(request, {
        user: {
          userId: user._id.toString(),
          sub: user._id.toString(),
          airlineId:
            user.role === UserRole.AIRLINE_MODERATOR
              ? (
                  user.assignedProviderId ??
                  user.airlineId?.toString() ??
                  null
                )
              : null,
          role: user.role,
          assignedProviderId: user.assignedProviderId ?? null,
          mustChangePassword: user.mustChangePassword ?? false,
        },
      });

      return true;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new UnauthorizedException('Invalid or expired session');
    }
  }
}