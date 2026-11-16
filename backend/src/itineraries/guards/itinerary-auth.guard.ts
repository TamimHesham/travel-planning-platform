import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';

@Injectable()
export class ItineraryAuthGuard implements CanActivate {
  constructor(private readonly jwtAuthGuard: JwtAuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    return this.jwtAuthGuard.canActivate(context);
  }
}