import { Module } from '@nestjs/common';
import {
  BOOKING_GATEWAYS,
  bookingGatewaysProvider,
} from './booking-gateways.provider';
import { STRIPE_CLIENT, stripeProvider } from './stripe.provider';

@Module({
  providers: [stripeProvider, bookingGatewaysProvider],
  exports: [STRIPE_CLIENT, BOOKING_GATEWAYS],
})
export class PaymentInfrastructureModule {}