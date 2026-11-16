import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserRole } from '../users/schemas/user.schema';

export interface HotelJwtPayload {
  sub: string;
  assignedProviderId?: string | null;
  role: UserRole;
}

export type HotelAuthenticatedRequest = Request & {
  user: HotelJwtPayload;
};

@Injectable()
export class HotelsAuthGuard implements CanActivate {
  constructor(private readonly jwtAuthGuard: JwtAuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.jwtAuthGuard.canActivate(context);

    const request = context.switchToHttp().getRequest<
      Request & {
        user: {
          userId: string;
          sub?: string;
          role: UserRole;
        };
      }
    >();

    if (
      request.user.role !== UserRole.ADMIN &&
      request.user.role !== UserRole.HOTEL_MODERATOR
    ) {
      throw new ForbiddenException(
        'An administrator or hotel moderator account is required',
      );
    }

    request.user.sub = request.user.userId;

    return true;
  }
}