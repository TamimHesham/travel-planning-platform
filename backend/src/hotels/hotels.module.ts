import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import {
  HotelBooking,
  HotelBookingSchema,
  HotelRoomNightClaim,
  HotelRoomNightClaimSchema,
} from '../hotel-bookings/schemas/hotel-booking.schema';
import { UsersModule } from '../users/users.module';
import { HotelsAuthGuard } from './hotels-auth.guard';
import { HotelsController } from './hotels.controller';
import { HotelsService } from './hotels.service';
import { Availability, AvailabilitySchema } from './schemas/availability.schema';
import { Hotel, HotelSchema } from './schemas/hotel.schema';
import { HotelReview, HotelReviewSchema } from './schemas/hotel-review.schema';
import { Room, RoomSchema } from './schemas/room.schema';

@Module({
  imports: [
    AuthModule,
    ReferenceDataModule,
    HotelBookingsModule,
    UsersModule,
    MongooseModule.forFeature([
      { name: HotelBooking.name, schema: HotelBookingSchema },
      { name: HotelRoomNightClaim.name, schema: HotelRoomNightClaimSchema },
      { name: Hotel.name, schema: HotelSchema },
      { name: HotelReview.name, schema: HotelReviewSchema },
      { name: Room.name, schema: RoomSchema },
      { name: Availability.name, schema: AvailabilitySchema },
    ]),
  ],
  controllers: [HotelsController],
  providers: [HotelsService, HotelsAuthGuard],
  exports: [HotelsService],
})
export class HotelsModule {}
