import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from './jwt-auth.guard';

export interface AuthenticatedRequest extends Request {
  user: { id: string; userId: string; role: string };
}

/** Booking controllers retain their id contract and share every session check. */
@Injectable()
export class JwtCookieAuthGuard implements CanActivate {
  constructor(private readonly auth: JwtAuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.auth.canActivate(context);
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    request.user.id = request.user.userId;
    return true;
  }
}
