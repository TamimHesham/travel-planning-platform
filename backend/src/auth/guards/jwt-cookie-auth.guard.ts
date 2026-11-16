import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { UsersService } from '../../users/users.service';
import { UserStatus } from '../../users/schemas/user.schema';

export interface AuthenticatedRequest extends Request {
  user: { id: string; role: string };
}

function readCookie(request: Request, name: string): string | undefined {
  const parsed = (request as Request & { cookies?: Record<string, string> }).cookies;
  if (parsed?.[name]) return parsed[name];
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) return undefined;
  const value = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : undefined;
}

@Injectable()
export class JwtCookieAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = readCookie(request, 'access_token');
    if (!token) throw new UnauthorizedException('Authentication is required');
    try {
      const payload = await this.jwtService.verifyAsync<{ sub: string; role: string }>(token);
      if (!payload.sub) throw new UnauthorizedException('Invalid access token');
      const user = await this.usersService.findById(payload.sub);
      if (!user || user.status !== UserStatus.ACTIVE) {
        throw new ForbiddenException('Account is not active');
      }
      request.user = { id: user._id.toString(), role: user.role };
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}
