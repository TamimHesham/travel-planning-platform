import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';

export function extractUserId(user: any): string | undefined {
  if (!user) return undefined;
  const id = user.userId ?? user.sub ?? user._id ?? user.id;
  return id ? String(id) : undefined;
}

@Injectable()
export class BlogAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    if (!extractUserId(request.user)) {
      throw new UnauthorizedException('Authentication required');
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
