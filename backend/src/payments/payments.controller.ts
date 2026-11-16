import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../users/schemas/user.schema';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { PaymentsService } from './payments.service';
import { ParseMongoIdPipe } from './pipes/parse-mongo-id.pipe';
import { BookingType } from './schemas/payment.schema';

type AuthenticatedRequest = Request & {
  user: { userId: string; role: string };
};

@ApiTags('Payments')
@ApiCookieAuth('access_token')
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.TRAVELER)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('bookings/:type/:id/policies')
  @ApiOperation({ summary: 'View provider policies before payment (PAY-02)' })
  getPolicies(
    @Param('type', new ParseEnumPipe(BookingType)) type: BookingType,
    @Param('id', ParseMongoIdPipe) id: string,
    @Req() req: Request,
  ) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.paymentsService.getPolicies(type, id, userId);
  }

  @Post('bookings/:type/:id/accept-policies')
  @ApiOperation({ summary: 'Accept provider policies, stored with timestamp (PAY-02)' })
  acceptPolicies(
    @Param('type', new ParseEnumPipe(BookingType)) type: BookingType,
    @Param('id', ParseMongoIdPipe) id: string,
    @Req() req: Request,
  ) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.paymentsService.acceptPolicies(type, id, userId);
  }

  @Post('payments')
  @ApiOperation({ summary: 'Create a Stripe PaymentIntent for a booking (PAY-01)' })
  createPayment(@Body() dto: CreatePaymentDto, @Req() req: Request) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.paymentsService.createPayment(userId, dto);
  }

  @Post('payments/:id/retry')
  @ApiOperation({ summary: 'Retry a failed payment before the hold expires (PAY-01)' })
  retryPayment(@Param('id', ParseMongoIdPipe) id: string, @Req() req: Request) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.paymentsService.retryPayment(userId, id);
  }

  @Get('payments/:id')
  @ApiOperation({ summary: 'View payment status (PAY-01)' })
  getPayment(@Param('id', ParseMongoIdPipe) id: string, @Req() req: Request) {
    const { userId } = (req as AuthenticatedRequest).user;
    return this.paymentsService.getPayment(userId, id);
  }
}