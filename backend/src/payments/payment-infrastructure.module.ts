import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FlightBookingsModule } from '../flight-bookings/flight-bookings.module';
import {
  FlightBooking,
  FlightBookingSchema,
} from '../flight-bookings/schemas/flight-booking.schema';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import {
  HotelBooking,
  HotelBookingSchema,
} from '../hotel-bookings/schemas/hotel-booking.schema';
import {
  BOOKING_GATEWAYS,
  bookingGatewaysProvider,
} from './booking-gateways.provider';
import { STRIPE_CLIENT, stripeProvider } from './stripe.provider';

@Module({
  imports: [
    FlightBookingsModule,
    HotelBookingsModule,
    MongooseModule.forFeature([
      { name: FlightBooking.name, schema: FlightBookingSchema },
      { name: HotelBooking.name, schema: HotelBookingSchema },
    ]),
  ],
  providers: [stripeProvider, bookingGatewaysProvider],
  exports: [STRIPE_CLIENT, BOOKING_GATEWAYS],
})
export class PaymentInfrastructureModule {}