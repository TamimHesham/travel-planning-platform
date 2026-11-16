import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { isMongoId, validateSync } from 'class-validator';
import { UsersService } from '../users/users.service';
import { UserRole, UserStatus } from '../users/schemas/user.schema';
import {
  AuditAction,
  AuditTargetType,
  RecordAuditLogDto,
} from '../audit-logs/dto/audit-log.dto';
import { AdminPasswordResetDto } from './dto/admin-password-reset.dto';

export interface AdminPasswordResetPlan {
  targetId: string;
  targetRole: UserRole.TRAVELER | UserRole.MODERATOR;
  currentStatus: UserStatus.ACTIVE | UserStatus.SUSPENDED;
  requiresPasswordChange: true;
  audit: RecordAuditLogDto;
}

@Injectable()
export class AdminPasswordResetService {
  constructor(private readonly users: UsersService) {}

  // ACC-07a: Read-only preparation, not authentication or password persistence.
  // actorId comes from Member 1's verified principal, never an HTTP request body.
  async preparePasswordReset(
    actorId: unknown,
    input: unknown,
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
    const actor = await this.users.findById(actorId);
    if (
      !actor ||
      actor.role !== UserRole.ADMIN ||
      actor.status !== UserStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'An authenticated active administrator is required',
      );
    }
    const target = await this.users.findById(dto.targetId);
    if (!target) throw new NotFoundException('Account not found');
    if (
      target.role !== UserRole.TRAVELER &&
      target.role !== UserRole.MODERATOR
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
          target.role === UserRole.MODERATOR
            ? AuditTargetType.MODERATOR
            : AuditTargetType.USER,
      },
    };
  }

  async resetPassword(actorId: unknown, input: unknown): Promise<never> {
    await this.preparePasswordReset(actorId, input);
    // No direct User writes, copied bcrypt implementation, lockout resets,
    // registration fallback, success response or premature audit record.
    throw new ServiceUnavailableException(
      'ACC-07a secure password persistence and forced password change are blocked pending Member 1 interfaces',
    );
  }
}
