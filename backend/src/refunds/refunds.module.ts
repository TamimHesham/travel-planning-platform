import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PaymentInfrastructureModule } from '../payments/payment-infrastructure.module';
import { Payment, PaymentSchema } from '../payments/schemas/payment.schema';
import { UsersModule } from '../users/users.module';
import { RefundsController } from './refunds.controller';
import { RefundsService } from './refunds.service';
import { Refund, RefundSchema } from './schemas/refund.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Refund.name, schema: RefundSchema },
      { name: Payment.name, schema: PaymentSchema },
    ]),
    AuthModule,
    UsersModule,
    NotificationsModule,
    PaymentInfrastructureModule,
  ],
  controllers: [RefundsController],
  providers: [RefundsService],
  exports: [RefundsService, MongooseModule],
})
export class RefundsModule {}