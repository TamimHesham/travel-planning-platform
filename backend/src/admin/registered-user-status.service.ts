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
  constructor(
    private readonly users: UsersService,
    @Optional() @InjectConnection() private readonly connection?: Connection,
  ) {}

  private async readAccount(id: string, session?: ClientSession) {
    if (!session) return this.users.findById(id);
    if (!this.connection) {
      throw new ServiceUnavailableException(
        'Transactional account reads are unavailable',
      );
    }
    return this.connection
      .model<User>(User.name)
      .findById(id)
      .select({ role: 1, status: 1 })
      .session(session)
      .lean()
      .exec();
  }

  // ACC-16: Internal read-only planning. actorId must come from Member 1's
  // authenticated principal, never a request body. This check reuses owner
  // account data; it neither authenticates identities nor replaces guards.
  async prepareUserStatusChange(
    actorId: unknown,
    input: unknown,
    action: unknown,
    session?: ClientSession,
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
    const administrator = await this.readAccount(actorId, session);
    if (
      !administrator ||
      administrator.role !== UserRole.ADMIN ||
      administrator.status !== UserStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'An authenticated active administrator is required',
      );
    }
    const target = await this.readAccount(dto.targetId, session);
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

  async suspendUser(actorId: unknown, input: unknown, session?: ClientSession) {
    const plan = await this.prepareUserStatusChange(
      actorId,
      input,
      AuditAction.SUSPEND,
      session,
    );
    this.requireTransaction(session);
    return this.users.suspendUser(plan.targetId, session);
  }

  async reactivateUser(
    actorId: unknown,
    input: unknown,
    session?: ClientSession,
  ) {
    const plan = await this.prepareUserStatusChange(
      actorId,
      input,
      AuditAction.REACTIVATE,
      session,
    );
    this.requireTransaction(session);
    return this.users.reactivateUser(plan.targetId, session);
  }

  private requireTransaction(
    session: ClientSession | undefined,
  ): asserts session is ClientSession {
    if (!session)
      throw new BadRequestException(
        'Account status execution requires the caller transaction session',
      );
    // Controller owns withTransaction and the audit insert. Do not duplicate
    // account writes, session revocation, login restrictions or audit events here.
    if (!session.inTransaction())
      throw new BadRequestException(
        'An active account mutation transaction is required',
      );
  }
}
