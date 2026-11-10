
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';

@Injectable()
export class ItineraryAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const authHeader = request.headers.authorization;

    const bearerToken =
      typeof authHeader === 'string' &&
      authHeader.startsWith('Bearer ')
        ? authHeader.slice(7)
        : undefined;

    const cookieHeader = request.headers.cookie as
      | string
      | undefined;

    const cookieToken = cookieHeader
      ?.split(';')
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith('access_token='))
      ?.slice('access_token='.length);

    const token = bearerToken ?? cookieToken;

    if (!token) {
      throw new UnauthorizedException(
        'Authentication required',
      );
    }

    try {
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        role?: string;
      }>(token, {
        secret: this.configService.getOrThrow<string>(
          'JWT_SECRET',
        ),
      });

      if (
        !payload ||
        typeof payload.sub !== 'string' ||
        !Types.ObjectId.isValid(payload.sub)
      ) {
        throw new UnauthorizedException(
          'Invalid authentication token',
        );
      }

      request.user = {
        userId: payload.sub,
        role: payload.role,
      };

      return true;
    } catch {
      throw new UnauthorizedException(
        'Invalid or expired authentication token',
      );
    }
  }
}
