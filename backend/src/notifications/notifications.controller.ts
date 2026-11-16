import {
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ParseMongoIdPipe } from '../payments/pipes/parse-mongo-id.pipe';
import { NotificationsService } from './notifications.service';

type AuthenticatedRequest = Request & {
  user: { userId: string; role: string };
};

@ApiTags('Notifications')
@ApiCookieAuth('access_token')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List my notifications, 10 per page (GEN-01)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  list(@Req() req: Request, @Query('page') page?: string) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.notificationsService.findForUser(userId, Number(page) || 1);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Number of unread notifications (GEN-01)' })
  unreadCount(@Req() req: Request) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.notificationsService.unreadCount(userId);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read (GEN-01)' })
  markAllRead(@Req() req: Request) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.notificationsService.markAllRead(userId);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark one notification as read (GEN-01)' })
  markRead(@Param('id', ParseMongoIdPipe) id: string, @Req() req: Request) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.notificationsService.markRead(userId, id);
  }
}