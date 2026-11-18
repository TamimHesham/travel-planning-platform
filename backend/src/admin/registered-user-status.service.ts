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
import { RegisteredUserTargetDto } from './dto/registered-user-status.dto';

export interface RegisteredUserStatusPlan {
  targetId: string;
  previousStatus: UserStatus.ACTIVE | UserStatus.SUSPENDED;
  nextStatus: UserStatus.ACTIVE | UserStatus.SUSPENDED;
  // GEN-07-compatible payload, not a persisted audit event or success receipt.
  audit: RecordAuditLogDto;
}

@Injectable()
export class RegisteredUserStatusService {
  constructor(private readonly users: UsersService) {}

  // ACC-16: Internal read-only planning. actorId must come from Member 1's
  // authenticated principal, never a request body. This check reuses owner
  // account data; it neither authenticates identities nor replaces guards.
  async prepareUserStatusChange(
    actorId: unknown,
    input: unknown,
    action: unknown,
  ): Promise<RegisteredUserStatusPlan> {
    if (typeof actorId !== 'string' || !isMongoId(actorId)) {
      throw new ForbiddenException(
        'An authenticated active administrator is required',
      );
    }
    if (action !== AuditAction.SUSPEND && action !== AuditAction.REACTIVATE) {
      throw new BadRequestException(
        'Unsupported registered-user status operation',
      );
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new BadRequestException('Target input must be an object');
    }
    const dto = plainToInstance(RegisteredUserTargetDto, input);
    const errors = validateSync(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });
    if (errors.length) {
      throw new BadRequestException({
        message: 'Invalid registered-user target',
        fields: errors.map((error) => error.property),
      });
    }
    const administrator = await this.users.findById(actorId);
    if (
      !administrator ||
      administrator.role !== UserRole.ADMIN ||
      administrator.status !== UserStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'An authenticated active administrator is required',
      );
    }
    const target = await this.users.findById(dto.targetId);
    if (!target) throw new NotFoundException('Registered user not found');
    // ACC-16 handles registered travelers, not admins or ACC-15 moderators.
    if (target.role !== UserRole.TRAVELER) {
      throw new ForbiddenException(
        'ACC-16 operations apply only to registered travelers',
      );
    }
    const previousStatus =
      action === AuditAction.SUSPEND ? UserStatus.ACTIVE : UserStatus.SUSPENDED;
    const nextStatus =
      action === AuditAction.SUSPEND ? UserStatus.SUSPENDED : UserStatus.ACTIVE;
    if (target.status !== previousStatus) {
      throw new ConflictException(
        'Account is not in the required state for this transition',
      );
    }
    return {
      targetId: dto.targetId,
      previousStatus,
      nextStatus,
      audit: {
        actorId,
        action,
        targetType: AuditTargetType.USER,
        targetId: dto.targetId,
      },
    };
  }

  async suspendUser(actorId: unknown, input: unknown): Promise<never> {
    await this.prepareUserStatusChange(actorId, input, AuditAction.SUSPEND);
    this.persistenceBlocked();
  }

  async reactivateUser(actorId: unknown, input: unknown): Promise<never> {
    await this.prepareUserStatusChange(actorId, input, AuditAction.REACTIVATE);
    this.persistenceBlocked();
  }

  private persistenceBlocked(): never {
    // Do not write the User model directly, use login-lockout APIs as suspension,
    // or record a successful audit event for an operation that never persisted.
    throw new ServiceUnavailableException(
      'ACC-16 status persistence and audit recording are blocked pending Member 1 account-status integration',
    );
  }
}
