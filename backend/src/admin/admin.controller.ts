import {
  BadRequestException,
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Request } from 'express';
import type { Connection } from 'mongoose';

import { ApiCookieAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AccountLifecycleService } from '../users/account-lifecycle.service';
import { ProviderStatusPersistenceService } from './provider-status-persistence.service';
import { AdminService } from './admin.service';
import { BookingInspectionService } from './booking-inspection.service';
import {
  ListAccountsDto,
  AccountListingPageDto,
} from './dto/list-accounts.dto';
import {
  ListAdministrativeBookingsDto,
  AdministrativeBookingPageDto,
} from './dto/booking-inspection.dto';
import { ListAuditLogsDto } from '../audit-logs/dto/audit-log.dto';
import { SetTemporaryPasswordDto } from './dto/set-temporary-password.dto';

import { ListUsersDto } from './dto/list-users.dto';
import { CreateModeratorDto } from './dto/create-moderator.dto';
import { UsersService } from '../users/users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/schemas/user.schema';
import { AuditLogsService } from '../audit-logs/audit-logs.service';

type AuthenticatedRequest = Request & {
  user: { userId: string; role: string; mustChangePassword?: boolean };
};

@ApiTags('Administration')
@ApiCookieAuth('access_token')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly usersService: UsersService,
    private readonly lifecycle: AccountLifecycleService,
    private readonly providerStatus: ProviderStatusPersistenceService,
    private readonly adminService: AdminService,
    private readonly bookingInspection: BookingInspectionService,
    private readonly auditLogsService: AuditLogsService,
    @InjectConnection() private readonly connection: Connection,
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
  async getAllUsers(@Query() query: ListUsersDto) {
    return this.usersService.findAllUsers(
      query.page,
      query.limit,
      query.search,
      query.role,
      query.status,
    );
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
  async suspendUser(@Param('id') userId: string, @Req() req: Request) {
    const admin = (req as AuthenticatedRequest).user;
    const session = await this.connection.startSession();
    try {
      const result = await session.withTransaction(async () => {
        const updated = await this.usersService.suspendUser(userId, session);
        await this.lifecycle.notifyAccount(userId, true, session);
        await this.auditLogsService.create(
          {
            action: 'USER_SUSPENDED',
            performedBy: admin.userId,
            targetUserId: userId,
            ipAddress: req.ip,
          },
          session,
        );
        return updated;
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  @Patch(['users/:id/reactivate', 'accounts/:id/reactivate'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async reactivateUser(@Param('id') userId: string, @Req() req: Request) {
    const admin = (req as AuthenticatedRequest).user;
    const session = await this.connection.startSession();
    try {
      const result = await session.withTransaction(async () => {
        const updated = await this.usersService.reactivateUser(userId, session);
        await this.lifecycle.notifyAccount(userId, false, session);
        await this.auditLogsService.create(
          {
            action: 'USER_REACTIVATED',
            performedBy: admin.userId,
            targetUserId: userId,
            ipAddress: req.ip,
          },
          session,
        );
        return updated;
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  @Post('moderators')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async createModerator(@Body() dto: CreateModeratorDto, @Req() req: Request) {
    const admin = (req as AuthenticatedRequest).user;
    const session = await this.connection.startSession();
    try {
      const result = await session.withTransaction(async () => {
        const moderator = await this.usersService.createModerator(dto, session);
        await this.auditLogsService.create(
          {
            action: 'MODERATOR_CREATED',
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
    } finally {
      await session.endSession();
    }
  }

  @Post('users/:id/reset-password')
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
  async resetUserPassword(@Param('id') userId: string, @Req() req: Request) {
    const admin = (req as AuthenticatedRequest).user;
    const session = await this.connection.startSession();
    try {
      const result = await session.withTransaction(async () => {
        const updated = await this.usersService.adminResetPassword(
          userId,
          session,
        );
        await this.auditLogsService.create(
          {
            action: 'USER_PASSWORD_RESET',
            performedBy: admin.userId,
            targetUserId: userId,
            ipAddress: req.ip,
          },
          session,
        );
        return updated;
      });
      return result;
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
  async getAuditLogs(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
  ) {
    if (page < 1)
      throw new BadRequestException('Page must be a positive integer');
    if (limit !== 10) {
      throw new BadRequestException('Page size must be 10');
    }
    return this.auditLogsService.findAll(page, limit);
  }
}
