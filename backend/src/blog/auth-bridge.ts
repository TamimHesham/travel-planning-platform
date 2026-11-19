import { UserRole } from '../users/schemas/user.schema';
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
export class OptionalJwtAuthGuard implements CanActivate {
  constructor(private readonly jwtAuthGuard: JwtAuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    delete request.user;
    try {
      await this.jwtAuthGuard.canActivate(context);
    } catch {
      delete request.user;
      return true;
    }
    return true;
  }
}

export const CurrentUserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | undefined => {
    const request = context.switchToHttp().getRequest();
    return extractUserId(request.user);
  },
);

@Injectable()
export class BlogAuthGuard implements CanActivate {
  constructor(private readonly jwtAuthGuard: JwtAuthGuard) {}
  canActivate(context: ExecutionContext) {
    return this.jwtAuthGuard.canActivate(context);
  }
}
export { OptionalJwtAuthGuard as OptionalBlogAuthGuard };

export type ContentViewer = { userId: string; role: UserRole };

export const CurrentContentViewer = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ContentViewer | undefined =>
    context.switchToHttp().getRequest().user,
);
