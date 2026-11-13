import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { Types } from 'mongoose';
import { UsersService } from '../users/users.service';
import { UserRole, UserStatus } from '../users/schemas/user.schema';

export interface HotelJwtPayload {
  sub: string;
  role: UserRole;
}

export type HotelAuthenticatedRequest = Request & {
  user: HotelJwtPayload;
};

@Injectable()
export class HotelsAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<HotelAuthenticatedRequest>();
    const bearerToken = request.headers.authorization
      ?.match(/^Bearer\s+(.+)$/i)?.[1];
    const token = request.cookies?.access_token ?? bearerToken;

    if (!token) {
      throw new UnauthorizedException('Authentication is required');
    }

    let payload: HotelJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<HotelJwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Access token is invalid or expired');
    }

    if (
      !Types.ObjectId.isValid(payload.sub) ||
      !Object.values(UserRole).includes(payload.role)
    ) {
      throw new UnauthorizedException('Access token is invalid');
    }

    const user = await this.usersService.findById(payload.sub);
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Account is not active');
    }
    if (user.role !== payload.role) {
      throw new UnauthorizedException('Access token is invalid');
    }

    request.user = payload;
    return true;
  }
}
