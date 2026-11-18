import {
  Body,
  Header,
  HttpException,
  InternalServerErrorException,
  ServiceUnavailableException,
  ForbiddenException,
  NotFoundException,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Request } from 'express';
import type { Connection } from 'mongoose';
import type { ClientSession } from 'mongoose';

import { BookingInspectionService } from './booking-inspection.service';
import { AccountLifecycleService } from '../users/account-lifecycle.service';
import { ProviderStatusPersistenceService } from './provider-status-persistence.service';
import { ListAccountsDto } from './dto/list-accounts.dto';
import { SetTemporaryPasswordDto } from './dto/set-temporary-password.dto';
import {
  AdministrativeBookingPageDto,
  ListAdministrativeBookingsDto,
} from './dto/booking-inspection.dto';
import { ListUsersDto } from './dto/list-users.dto';
import {
  CreateModeratorDto,
  CreatedModeratorResponseDto,
} from './dto/create-moderator.dto';
import { ModeratorCreationService } from './moderator-creation.service';
import { UsersService } from '../users/users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  ApiTags,
  ApiBadRequestResponse,
  ApiExtraModels,
  getSchemaPath,
  ApiCookieAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiServiceUnavailableResponse,
  ApiNotFoundResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { AccountListingPageDto } from './dto/list-accounts.dto';
import { RegisteredUserStatusService } from './registered-user-status.service';
import { ModeratorProviderStatusService } from './moderator-provider-status.service';
import { ModeratorStatusResponseDto } from './dto/moderator-provider-status.dto';
import { AdminPasswordResetService } from './admin-password-reset.service';
import {
  AdminPasswordResetPathDto,
  AdminPasswordResetResponseDto,
} from './dto/admin-password-reset.dto';
import {
  AccountStatusPathDto,
  RegisteredUserStatusResponseDto,
} from './dto/registered-user-status.dto';
import {
  AdministrativeAuditLogPageDto,
  AuditTargetType,
  ListAuditLogsDto,
} from '../audit-logs/dto/audit-log.dto';

type AuthenticatedRequest = Request & {
  user: { userId: string; role: string; mustChangePassword?: boolean };
};

@ApiTags('Administration')
@ApiCookieAuth('access_token')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly lifecycle: AccountLifecycleService,
    private readonly providerStatus: ProviderStatusPersistenceService,
    private readonly bookingInspection: BookingInspectionService,
    private readonly usersService: UsersService,
    private readonly auditLogsService: AuditLogsService,
    @InjectConnection() private readonly connection: Connection,
    private readonly adminService: AdminService,
    private readonly registeredUserStatus: RegisteredUserStatusService,
    private readonly adminPasswordReset: AdminPasswordResetService,
    private readonly moderatorCreation: ModeratorCreationService,
    private readonly moderatorProviderStatus: ModeratorProviderStatusService,
  ) {}

  @Get('test')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  testAdminAccess() {
    return { message: 'Admin access granted' };
  }

  @Get('accounts')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOkResponse({ type: AccountListingPageDto })
  listAccounts(@Query() query: ListAccountsDto) {
    return this.adminService.listAccounts(query);
  }

  @Get('users')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'List all accounts (ACC-14)',
    description:
      'Administrator only. Fixed pages of 10, newest registration then ID descending. ' +
      'Literal case-insensitive first-name, last-name or email search; exact role/status filters. ' +
      'Preserves the existing data/pagination response.',
  })
  @ApiOkResponse({ type: AccountListingPageDto })
  @ApiBadRequestResponse({
    description: 'Invalid filters or page; limit must be 10',
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, expired, revoked or inactive session',
  })
  @ApiForbiddenResponse({
    description:
      'Administrator role required; mandatory password change must be completed',
  })
  async getAllUsers(@Query() query: ListUsersDto) {
    const { limit: _limit, ...filters } = query;
    return this.adminService.listAccounts(filters);
  }

  @Get('users/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async getUserById(@Param('id') userId: string) {
    return this.usersService.findUserByIdForAdmin(userId);
  }

  @Patch(['users/:id/suspend', 'accounts/:id/suspend'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Suspend traveler/moderator (ACC-16 / ACC-15)',
    description:
      'Administrator only. Traveler transitions require active -> suspended or suspended -> active respectively; ' +
      'repeated/deleted traveler and moderator states return 409. Account changes, notifications and audit records commit atomically. ' +
      'Administrator/unknown-role targets are forbidden. Bookings and content are unchanged. ' +
      'Actor comes from the authenticated session; action/target come from the route, not the body.',
  })
  @ApiExtraModels(RegisteredUserStatusResponseDto, ModeratorStatusResponseDto)
  @ApiOkResponse({
    schema: {
      anyOf: [
        { $ref: getSchemaPath(RegisteredUserStatusResponseDto) },
        { $ref: getSchemaPath(ModeratorStatusResponseDto) },
      ],
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid account ID or owner conditional-update rejection',
  })
  @ApiConflictResponse({
    description:
      'Traveler/moderator is not in the required active/suspended state',
  })
  @ApiNotFoundResponse({ description: 'Account not found' })
  @ApiUnauthorizedResponse({ description: 'Valid active session required' })
  @ApiForbiddenResponse({
    description:
      'Administrator access required; administrator and unknown-role targets are ineligible',
  })
  async suspendUser(
    @Param() target: AccountStatusPathDto,
    @Req() req: Request,
  ) {
    const userId = target.id;
    const admin = (req as AuthenticatedRequest).user;
    const session = await this.connection.startSession();
    let result;
    try {
      result = await session.withTransaction(async () => {
        const targetType = await this.accountStatusTargetType(userId, session);
        const updated =
          targetType === AuditTargetType.USER
            ? await this.registeredUserStatus.suspendUser(
                admin.userId,
                { targetId: userId },
                session,
              )
            : await this.moderatorProviderStatus.suspendModerator(
                admin.userId,
                { targetId: userId },
                session,
              );
        await this.lifecycle.notifyAccount(userId, true, session);
        await this.auditLogsService.create(
          {
            action: 'USER_SUSPENDED',
            targetType,
            performedBy: admin.userId,
            targetUserId: userId,
            ipAddress: req.ip,
          },
          session,
        );
        return { updated, targetType };
      });
    } finally {
      await session.endSession();
    }
    if (!result)
      throw new InternalServerErrorException('Account status mutation failed');
    return result.updated;
  }

  @Patch(['users/:id/reactivate', 'accounts/:id/reactivate'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Reactivate traveler/moderator (ACC-16 / ACC-15)',
    description:
      'Administrator only. Traveler transitions require active -> suspended or suspended -> active respectively; ' +
      'repeated/deleted traveler and moderator states return 409. Account changes, notifications and audit records commit atomically. ' +
      'Administrator/unknown-role targets are forbidden. Bookings and content are unchanged. ' +
      'Actor comes from the authenticated session; action/target come from the route, not the body.',
  })
  @ApiExtraModels(RegisteredUserStatusResponseDto, ModeratorStatusResponseDto)
  @ApiOkResponse({
    schema: {
      anyOf: [
        { $ref: getSchemaPath(RegisteredUserStatusResponseDto) },
        { $ref: getSchemaPath(ModeratorStatusResponseDto) },
      ],
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid account ID or owner conditional-update rejection',
  })
  @ApiConflictResponse({
    description:
      'Traveler/moderator is not in the required active/suspended state',
  })
  @ApiNotFoundResponse({ description: 'Account not found' })
  @ApiUnauthorizedResponse({ description: 'Valid active session required' })
  @ApiForbiddenResponse({
    description:
      'Administrator access required; administrator and unknown-role targets are ineligible',
  })
  async reactivateUser(
    @Param() target: AccountStatusPathDto,
    @Req() req: Request,
  ) {
    const userId = target.id;
    const admin = (req as AuthenticatedRequest).user;
    const session = await this.connection.startSession();
    let result;
    try {
      result = await session.withTransaction(async () => {
        const targetType = await this.accountStatusTargetType(userId, session);
        const updated =
          targetType === AuditTargetType.USER
            ? await this.registeredUserStatus.reactivateUser(
                admin.userId,
                { targetId: userId },
                session,
              )
            : await this.moderatorProviderStatus.reactivateModerator(
                admin.userId,
                { targetId: userId },
                session,
              );
        await this.lifecycle.notifyAccount(userId, false, session);
        await this.auditLogsService.create(
          {
            action: 'USER_REACTIVATED',
            targetType,
            performedBy: admin.userId,
            targetUserId: userId,
            ipAddress: req.ip,
          },
          session,
        );
        return { updated, targetType };
      });
    } finally {
      await session.endSession();
    }
    if (!result)
      throw new InternalServerErrorException('Account status mutation failed');
    return result.updated;
  }

  @Post('moderators')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Create a hotel or airline moderator (ACC-13)',
    description:
      'Admin sets the initial temporaryPassword and retains it for handoff; the response never echoes it. One assignedProviderId is required and role selects provider type. Airline existence uses the owner lookup; canonical airline authorization uses the saved assignment. Both provider types are checked transactionally by the account owner; hotel authorization uses the canonical saved assignment. Password change on first login is enforced by the canonical guard.',
  })
  @ApiCreatedResponse({ type: CreatedModeratorResponseDto })
  @ApiBadRequestResponse({
    description:
      'Invalid names/email/password/role or multiple/invalid provider selections',
  })
  @ApiUnauthorizedResponse({ description: 'Valid active session required' })
  @ApiForbiddenResponse({ description: 'Active administrator required' })
  @ApiNotFoundResponse({
    description:
      'Selected airline not found or ID belongs to another provider type',
  })
  @ApiConflictResponse({ description: 'Email already registered' })
  @ApiServiceUnavailableResponse({
    description:
      'Transactional account/provider lookup unavailable; no account created',
  })
  async createModerator(@Body() dto: CreateModeratorDto, @Req() req: Request) {
    const admin = (req as AuthenticatedRequest).user;
    const session = await this.connection.startSession();
    try {
      const result = await session.withTransaction(async () => {
        const moderator = await this.moderatorCreation.createModerator(
          dto,
          session,
          admin.userId,
        );
        await this.auditLogsService.create(
          {
            action: 'MODERATOR_CREATED',
            targetType: AuditTargetType.MODERATOR,
            performedBy: admin.userId,
            targetUserId: moderator.moderator.id,
            details: { assignedProviderId: dto.assignedProviderId },
            ipAddress: req.ip,
          },
          session,
        );
        return moderator;
      });
      return result;
    } catch (error: unknown) {
      if (error instanceof HttpException && error.getStatus() < 500)
        throw error;
      // Only our fixed dependency errors may propagate; never expose driver data.
      if (error instanceof HttpException && error.getStatus() === 503)
        throw new ServiceUnavailableException(
          'Moderator creation is unavailable pending owner integration',
        );
      throw new InternalServerErrorException('Moderator creation failed');
    } finally {
      await session.endSession();
    }
  }

  @Post('users/:id/reset-password')
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async setTemporaryPassword(
    @Param('id') userId: string,
    @Body() dto: SetTemporaryPasswordDto,
    @Req() req: Request,
  ) {
    const admin = (req as AuthenticatedRequest).user;
    const session = await this.connection.startSession();
    try {
      return await session.withTransaction(async () => {
        await this.usersService.adminResetPassword(
          userId,
          session,
          dto.password,
        );
        await this.auditLogsService.create(
          {
            action: 'USER_PASSWORD_RESET',
            targetType: await this.auditAccountTargetType(userId, session),
            performedBy: admin.userId,
            targetUserId: userId,
            ipAddress: req.ip,
          },
          session,
        );
        return {
          userId,
          mustChangePassword: true,
          message: 'Temporary password set successfully',
        };
      });
    } finally {
      await session.endSession();
    }
  }

  @Patch('users/:id/reset-password')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Reset user/moderator password (ACC-07a)',
    description:
      'Administrator only. Member 1 generates a temporary password and returns it only to the authenticated administrator after the account/audit transaction commits. No password body or email delivery. Active/suspended travelers and generic/hotel/airline moderators are eligible; suspension is preserved. Existing sessions are revoked and password change is mandatory at next login. Treat the response as confidential; do not log or cache it.',
  })
  @ApiOkResponse({ type: AdminPasswordResetResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid account ID or owner conditional-update rejection',
  })
  @ApiUnauthorizedResponse({ description: 'Valid active session required' })
  @ApiForbiddenResponse({
    description:
      'Active administrator required; administrator and unknown-role targets are ineligible',
  })
  @ApiNotFoundResponse({ description: 'Account not found' })
  @ApiConflictResponse({
    description: 'Deleted/unsupported account state is ineligible',
  })
  async resetUserPassword(
    @Param() target: AdminPasswordResetPathDto,
    @Req() req: Request,
  ) {
    const userId = target.id;
    const admin = (req as AuthenticatedRequest).user;
    const session = await this.connection.startSession();
    try {
      const result = await session.withTransaction(async () => {
        const updated = await this.adminPasswordReset.resetPassword(
          admin.userId,
          { targetId: userId },
          session,
        );
        await this.auditLogsService.create(
          {
            action: 'USER_PASSWORD_RESET',
            targetType: await this.auditAccountTargetType(userId, session),
            performedBy: admin.userId,
            targetUserId: userId,
            ipAddress: req.ip,
          },
          session,
        );
        return updated;
      });
      return result;
    } catch (error: unknown) {
      // Do not attach underlying errors/causes: a failed password write may carry
      // credential-bearing database diagnostics. Known validation errors are safe.
      if (error instanceof HttpException && error.getStatus() < 500)
        throw error;
      throw new InternalServerErrorException(
        'Administrator password reset failed',
      );
    } finally {
      await session.endSession();
    }
  }

  @Patch('providers/:type/:id/deactivate')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  deactivateProvider(
    @Param('type') type: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.providerStatus.setActive(req.user.userId, type, id, false);
  }

  @Patch('providers/:type/:id/reactivate')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  reactivateProvider(
    @Param('type') type: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.providerStatus.setActive(req.user.userId, type, id, true);
  }

  @Get('bookings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOkResponse({ type: AdministrativeBookingPageDto })
  @ApiBadRequestResponse({
    description: 'Invalid booking filters, dates or page',
  })
  @ApiUnauthorizedResponse({ description: 'Valid active session required' })
  @ApiForbiddenResponse({ description: 'Administrator access required' })
  getAllBookings(@Query() query: ListAdministrativeBookingsDto) {
    return this.bookingInspection.listBookings(query);
  }

  @Get('audit-logs/search')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  searchAuditLogs(@Query() query: ListAuditLogsDto) {
    return this.auditLogsService.list(query);
  }

  @Get('audit-logs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'List administrative audit logs (GEN-07)',
    description:
      'Fixed pages of 10, newest timestamp then ID descending. Canonical filters also match known legacy records. action preserves known legacy names; canonicalAction supplies the normalized action. Metadata is allowlisted.',
  })
  @ApiOkResponse({ type: AdministrativeAuditLogPageDto })
  @ApiBadRequestResponse({
    description: 'Invalid filters, timestamp range or page; limit must be 10',
  })
  @ApiUnauthorizedResponse({ description: 'Valid active session required' })
  @ApiForbiddenResponse({
    description:
      'Administrator role required; mandatory password change must be completed',
  })
  async getAuditLogs(@Query() query: ListAuditLogsDto) {
    const { page, limit, ...filters } = query;
    return this.auditLogsService.findAll(page, limit ?? 10, filters);
  }

  private async accountStatusTargetType(
    userId: string,
    session: ClientSession,
  ) {
    const account = await this.connection
      .model<User>(User.name)
      .findById(userId)
      .select({ role: 1 })
      .session(session)
      .lean()
      .exec();
    if (!account) throw new NotFoundException('Account not found');
    if (account.role === UserRole.TRAVELER) return AuditTargetType.USER;
    if (
      [
        UserRole.MODERATOR,
        UserRole.HOTEL_MODERATOR,
        UserRole.AIRLINE_MODERATOR,
      ].includes(account.role)
    )
      return AuditTargetType.MODERATOR;
    throw new ForbiddenException(
      'Administrator and unknown-role accounts are not eligible for account status changes',
    );
  }

  private async auditAccountTargetType(userId: string, session: ClientSession) {
    // Read only the owner's existing role in the SAME mutation transaction.
    // Do not alter owner return contracts or derive the target role from a body.
    const account = await this.connection
      .model<User>(User.name)
      .findById(userId)
      .select({ role: 1 })
      .session(session)
      .lean()
      .exec();
    return account &&
      [
        UserRole.MODERATOR,
        UserRole.HOTEL_MODERATOR,
        UserRole.AIRLINE_MODERATOR,
      ].includes(account.role)
      ? AuditTargetType.MODERATOR
      : AuditTargetType.USER;
  }
}
