import { Controller, Get, Param, ParseEnumPipe, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ParseMongoIdPipe } from '../payments/pipes/parse-mongo-id.pipe';
import { BookingType } from '../payments/schemas/payment.schema';
import { UserRole } from '../users/schemas/user.schema';
import { RefundsService } from './refunds.service';

type AuthenticatedRequest = Request & {
  user: { userId: string; role: string };
};

@ApiTags('Refunds')
@ApiCookieAuth('access_token')
@Controller('refunds')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.TRAVELER)
export class RefundsController {
  constructor(private readonly refundsService: RefundsService) {}

  @Get('booking/:type/:id')
  @ApiOperation({ summary: 'Refund status of a cancelled booking (PAY-03)' })
  getRefundForBooking(
    @Param('type', new ParseEnumPipe(BookingType)) type: BookingType,
    @Param('id', ParseMongoIdPipe) id: string,
    @Req() req: Request,
  ) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.refundsService.getRefundForBooking(userId, type, id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'View refund status (PAY-03)' })
  getRefund(@Param('id', ParseMongoIdPipe) id: string, @Req() req: Request) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.refundsService.getRefund(userId, id);
  }
}