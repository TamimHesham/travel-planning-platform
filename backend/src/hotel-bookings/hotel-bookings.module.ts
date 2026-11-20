import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { HotelBookingsController } from './hotel-bookings.controller';
import { HotelBookingsService } from './hotel-bookings.service';
import { MongooseModule } from '@nestjs/mongoose';
import { HotelBooking, HotelBookingSchema, HotelRoomNightClaim, HotelRoomNightClaimSchema } from './schemas/hotel-booking.schema';
import { Availability, AvailabilitySchema } from '../hotels/schemas/availability.schema';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    AuthModule,
    NotificationsModule,
    MongooseModule.forFeature([
      { name: HotelBooking.name, schema: HotelBookingSchema },
      { name: HotelRoomNightClaim.name, schema: HotelRoomNightClaimSchema },
      { name: Availability.name, schema: AvailabilitySchema },
    ]),
  ],
  controllers: [HotelBookingsController],
  providers: [HotelBookingsService],
  exports: [HotelBookingsService],
})
export class HotelBookingsModule {}
