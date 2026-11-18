import {
  CanActivate,
  ExecutionContext,
  Injectable,
  createParamDecorator,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

export function extractUserId(user: any): string | undefined {
  if (!user) return undefined;
  const id = user.userId ?? user.sub ?? user._id ?? user.id;
  return id ? String(id) : undefined;
}

@Injectable()
export class BlogAuthGuard implements CanActivate {
  constructor(private readonly auth: JwtAuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    return this.auth.canActivate(context);
  }
}

@Injectable()
export class OptionalBlogAuthGuard implements CanActivate {
  constructor(private readonly auth: JwtAuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    if (!request.cookies?.access_token) {
      // Guest requests never inherit an unverified identity from another source.
      delete request.user;
      return true;
    }
    return this.auth.canActivate(context);
  }
}

export const CurrentUserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | undefined => {
    const request = context.switchToHttp().getRequest();
    return extractUserId(request.user);
  },
);
