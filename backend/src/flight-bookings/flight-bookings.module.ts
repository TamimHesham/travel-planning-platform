import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { FlightBookingsController } from './flight-bookings.controller';
import { FlightBookingsService } from './flight-bookings.service';
import { MongooseModule } from '@nestjs/mongoose';
import { FlightBooking, FlightBookingSchema, FlightSeatClaim, FlightSeatClaimSchema } from './schemas/flight-booking.schema';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    AuthModule,
    NotificationsModule,
    MongooseModule.forFeature([
      { name: FlightBooking.name, schema: FlightBookingSchema },
      { name: FlightSeatClaim.name, schema: FlightSeatClaimSchema },
    ]),
  ],
  controllers: [FlightBookingsController],
  providers: [FlightBookingsService],
  exports: [FlightBookingsService],
})
export class FlightBookingsModule {}
