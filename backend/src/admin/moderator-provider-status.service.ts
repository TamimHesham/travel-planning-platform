import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { plainToInstance } from 'class-transformer';
import { isMongoId, validateSync } from 'class-validator';
import { UsersService } from '../users/users.service';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import {
  AuditAction,
  AuditTargetType,
  RecordAuditLogDto,
} from '../audit-logs/dto/audit-log.dto';
import {
  Acc15ProviderType,
  ModeratorTargetDto,
  ProviderTargetDto,
} from './dto/moderator-provider-status.dto';

function validateInput<T extends object>(type: new () => T, input: unknown): T {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException('ACC-15 target must be an object');
  }
  const dto = plainToInstance(type, input);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
    validationError: { target: false, value: false },
  });
  if (errors.length)
    throw new BadRequestException({
      message: 'Invalid ACC-15 target',
      fields: errors.map((error) => error.property),
    });
  return dto;
}

function validateActorId(actorId: unknown): asserts actorId is string {
  if (typeof actorId !== 'string' || !isMongoId(actorId)) {
    throw new ForbiddenException(
      'An authenticated active administrator is required',
    );
  }
}

export interface ModeratorStatusPlan {
  targetId: string;
  previousStatus: UserStatus.ACTIVE | UserStatus.SUSPENDED;
  nextStatus: UserStatus.ACTIVE | UserStatus.SUSPENDED;
  audit: RecordAuditLogDto;
  requiresInAppNotification: true;
}

export interface ProviderStatusPlan {
  providerType: Acc15ProviderType;
  providerId: string;
  previousActive: boolean;
  nextActive: boolean;
  providerSearchEligible: boolean;
  providerBookingEligible: boolean;
  preserveConfirmedBookings: true;
  audit: RecordAuditLogDto;
  requiresInAppNotification: true;
}

// ACC-15 PURE POLICY, NOT A PROVIDER LOOKUP/UPDATE API. The caller must already
// authorize actorId, verify provider existence and obtain currentActive from
// the owner's trusted persisted state. Never take it from an HTTP body.
// Boolean activity here is a normalized policy input, not an invented schema.
export function planProviderStatusTransition(
  actorId: unknown,
  input: unknown,
  currentActive: unknown,
  action: unknown,
): ProviderStatusPlan {
  validateActorId(actorId);
  const target = validateInput(ProviderTargetDto, input);
  if (typeof currentActive !== 'boolean')
    throw new BadRequestException(
      'Trusted provider activity state is required',
    );
  if (action !== AuditAction.DEACTIVATE && action !== AuditAction.REACTIVATE) {
    throw new BadRequestException('Unsupported provider operation');
  }
  const nextActive = action === AuditAction.REACTIVATE;
  if (currentActive === nextActive)
    throw new ConflictException('Provider is already in the requested state');
  return {
    ...target,
    previousActive: currentActive,
    nextActive,
    // Provider-level gates only; individual listing availability/status rules
    // still apply after reactivation. No flight/hotel/booking state is changed.
    providerSearchEligible: nextActive,
    providerBookingEligible: nextActive,
    preserveConfirmedBookings: true,
    requiresInAppNotification: true,
    audit: {
      actorId,
      action,
      targetId: target.providerId,
      targetType:
        target.providerType === Acc15ProviderType.AIRLINE
          ? AuditTargetType.AIRLINE
          : AuditTargetType.HOTEL,
    },
  };
}

@Injectable()
export class ModeratorProviderStatusService {
  constructor(
    private readonly users: UsersService,
    @Optional() @InjectConnection() private readonly connection?: Connection,
    @Optional() private readonly notifications?: NotificationsService,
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

  // This current-account check is not authentication; actorId must come from
  // Member 1's verified principal. It does not replace the HTTP admin guards.
  private async requireAdministrator(
    actorId: string,
    session?: ClientSession,
  ): Promise<void> {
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
  }

  async prepareModeratorStatusChange(
    actorId: unknown,
    input: unknown,
    action: unknown,
    session?: ClientSession,
  ): Promise<ModeratorStatusPlan> {
    validateActorId(actorId);
    const target = validateInput(ModeratorTargetDto, input);
    if (action !== AuditAction.SUSPEND && action !== AuditAction.REACTIVATE) {
      throw new BadRequestException('Unsupported moderator operation');
    }
    await this.requireAdministrator(actorId, session);
    const moderator = await this.readAccount(target.targetId, session);
    if (!moderator) throw new NotFoundException('Moderator not found');
    if (
      ![
        UserRole.MODERATOR,
        UserRole.AIRLINE_MODERATOR,
        UserRole.HOTEL_MODERATOR,
      ].includes(moderator.role)
    ) {
      throw new ForbiddenException(
        'ACC-15 account operations apply only to moderators',
      );
    }
    const previousStatus =
      action === AuditAction.SUSPEND ? UserStatus.ACTIVE : UserStatus.SUSPENDED;
    const nextStatus =
      action === AuditAction.SUSPEND ? UserStatus.SUSPENDED : UserStatus.ACTIVE;
    if (moderator.status !== previousStatus)
      throw new ConflictException(
        'Moderator is not in the required state for this transition',
      );
    return {
      targetId: target.targetId,
      previousStatus,
      nextStatus,
      requiresInAppNotification: true,
      audit: {
        actorId,
        action,
        targetId: target.targetId,
        targetType: AuditTargetType.MODERATOR,
      },
    };
  }

  async suspendModerator(
    actorId: unknown,
    input: unknown,
    session?: ClientSession,
  ) {
    const plan = await this.prepareModeratorStatusChange(
      actorId,
      input,
      AuditAction.SUSPEND,
      session,
    );
    this.requireTransaction(session);
    return this.users.suspendUser(plan.targetId, session);
  }

  async reactivateModerator(
    actorId: unknown,
    input: unknown,
    session?: ClientSession,
  ) {
    const plan = await this.prepareModeratorStatusChange(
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
    if (!session || !session.inTransaction())
      throw new BadRequestException(
        'Moderator status execution requires the caller active transaction',
      );
    // Caller owns the single audit insert and transaction; notifications happen
    // after commit because Member 5's create interface has no session argument.
  }

  async notifyModeratorStatusChange(
    targetId: string,
    status: UserStatus,
  ): Promise<{
    status: 'created' | 'failed' | 'unavailable';
    transactional: false;
  }> {
    if (
      !isMongoId(targetId) ||
      (status !== UserStatus.ACTIVE && status !== UserStatus.SUSPENDED)
    )
      throw new BadRequestException(
        'Invalid committed moderator notification event',
      );
    if (!this.notifications)
      return { status: 'unavailable', transactional: false };
    const suspended = status === UserStatus.SUSPENDED;
    try {
      await this.notifications.create(
        targetId,
        suspended
          ? NotificationType.ACCOUNT_SUSPENSION
          : NotificationType.GENERAL,
        suspended
          ? 'Moderator account suspended'
          : 'Moderator account reactivated',
        suspended
          ? 'Your moderator account was suspended.'
          : 'Your moderator account was reactivated.',
        {
          accountId: targetId,
          action: suspended ? AuditAction.SUSPEND : AuditAction.REACTIVATE,
          status,
        },
      );
      // Created means an in-app record was saved, not read/delivered to a device.
      return { status: 'created', transactional: false };
    } catch {
      // Account+audit already committed. Do not imply rollback, throw a false
      // mutation failure, log raw owner errors or claim a durable retry was queued.
      return { status: 'failed', transactional: false };
    }
  }

  async deactivateProvider(actorId: unknown, input: unknown): Promise<never> {
    return this.providerOperation(actorId, input);
  }

  async reactivateProvider(actorId: unknown, input: unknown): Promise<never> {
    return this.providerOperation(actorId, input);
  }

  private async providerOperation(
    actorId: unknown,
    input: unknown,
  ): Promise<never> {
    validateActorId(actorId);
    validateInput(ProviderTargetDto, input);
    await this.requireAdministrator(actorId);
    // No compatible lifecycle lookup/write contract exists. Never accept client state as a substitute,
    // invent a provider schema, modify a moderator or cancel existing bookings.
    throw new ServiceUnavailableException(
      'ACC-15 provider lookup/persistence, audit and notifications are blocked pending airline/hotel and notification owner interfaces',
    );
  }
}
