import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  Optional,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { plainToInstance } from 'class-transformer';
import { isMongoId, validateSync } from 'class-validator';
import { UsersService } from '../users/users.service';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import {
  AuditAction,
  AuditTargetType,
  RecordAuditLogDto,
} from '../audit-logs/dto/audit-log.dto';
import { AdminPasswordResetDto } from './dto/admin-password-reset.dto';

export interface AdminPasswordResetPlan {
  targetId: string;
  targetRole: Exclude<UserRole, UserRole.ADMIN>;
  currentStatus: UserStatus.ACTIVE | UserStatus.SUSPENDED;
  requiresPasswordChange: true;
  audit: RecordAuditLogDto;
}

@Injectable()
export class AdminPasswordResetService {
  constructor(
    private readonly users: UsersService,
    @Optional() @InjectConnection() private readonly connection?: Connection,
  ) {}

  private async readAccount(id: string, session?: ClientSession) {
    if (!session) return this.users.findById(id);
    if (!this.connection)
      throw new ServiceUnavailableException(
        'Transactional account reads are unavailable',
      );
    return this.connection
      .model<User>(User.name)
      .findById(id)
      .select({ role: 1, status: 1 })
      .session(session)
      .lean()
      .exec();
  }

  // ACC-07a: Read-only preparation, not authentication or password persistence.
  // actorId comes from Member 1's verified principal, never an HTTP request body.
  async preparePasswordReset(
    actorId: unknown,
    input: unknown,
    session?: ClientSession,
  ): Promise<AdminPasswordResetPlan> {
    if (typeof actorId !== 'string' || !isMongoId(actorId)) {
      throw new ForbiddenException(
        'An authenticated active administrator is required',
      );
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new BadRequestException('Password-reset input must be an object');
    }
    const dto = plainToInstance(AdminPasswordResetDto, input);
    const errors = validateSync(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });
    if (errors.length) {
      // Do not return DTOs, rejected values, raw validator errors or credentials.
      throw new BadRequestException({
        message: 'Invalid password-reset input',
        fields: errors.map((error) => error.property),
      });
    }
    const actor = await this.readAccount(actorId, session);
    if (
      !actor ||
      actor.role !== UserRole.ADMIN ||
      actor.status !== UserStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'An authenticated active administrator is required',
      );
    }
    const target = await this.readAccount(dto.targetId, session);
    if (!target) throw new NotFoundException('Account not found');
    if (
      target.role !== UserRole.TRAVELER &&
      target.role !== UserRole.MODERATOR &&
      target.role !== UserRole.AIRLINE_MODERATOR &&
      target.role !== UserRole.HOTEL_MODERATOR
    ) {
      throw new ForbiddenException(
        'ACC-07a targets must be users or moderators',
      );
    }
    if (
      target.status !== UserStatus.ACTIVE &&
      target.status !== UserStatus.SUSPENDED
    ) {
      throw new ConflictException('Account is not eligible for password reset');
    }
    // Never include the request, password, existing hash or account document.
    // A reset does not reactivate a suspended account or change its role.
    return {
      targetId: dto.targetId,
      targetRole: target.role,
      currentStatus: target.status,
      requiresPasswordChange: true,
      audit: {
        actorId,
        targetId: dto.targetId,
        action: AuditAction.RESET_PASSWORD,
        targetType:
          target.role === UserRole.TRAVELER
            ? AuditTargetType.USER
            : AuditTargetType.MODERATOR,
      },
    };
  }

  async resetPassword(
    actorId: unknown,
    input: unknown,
    session?: ClientSession,
  ) {
    const plan = await this.preparePasswordReset(actorId, input, session);
    if (!session || !session.inTransaction()) {
      throw new BadRequestException(
        'Password reset execution requires the caller active transaction session',
      );
    }
    // Member 1 alone generates/hashes the password, invalidates sessions and
    // enforces forced change. Controller owns the one audit insert and handoff.
    return this.users.adminResetPassword(plan.targetId, session);
  }
}
