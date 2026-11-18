import { AuthModule } from '../auth/auth.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { Module } from '@nestjs/common';
import { ProviderStatusPersistenceService } from './provider-status-persistence.service';
import { ProviderBookingsController } from './provider-bookings.controller';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { MongoBookingInspectionReader } from './mongo-booking-inspection.reader';
import {
  FlightBooking,
  FlightBookingSchema,
} from '../flight-bookings/schemas/flight-booking.schema';
import {
  HotelBooking,
  HotelBookingSchema,
} from '../hotel-bookings/schemas/hotel-booking.schema';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../users/schemas/user.schema';
import { UsersModule } from '../users/users.module';
import { FlightsModule } from '../flights/flights.module';
import { ModeratorCreationService } from './moderator-creation.service';
import { RegisteredUserStatusService } from './registered-user-status.service';
import { ModeratorProviderStatusService } from './moderator-provider-status.service';
import { AdminPasswordResetService } from './admin-password-reset.service';
import { BookingInspectionService } from './booking-inspection.service';
import { ContentModerationService } from './content-moderation.service';
import {
  MODERATION_READER,
  UnavailableModerationReader,
} from './content-moderation.reader';
import { BOOKING_INSPECTION_READER } from './booking-inspection.reader';

@Module({
  // ACC-14: Reuse the owner's existing schema. No new account schema or writes.
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: FlightBooking.name, schema: FlightBookingSchema },
      { name: HotelBooking.name, schema: HotelBookingSchema },
      { name: Hotel.name, schema: HotelSchema },
      { name: Airline.name, schema: AirlineSchema },
    ]),
    UsersModule,
    FlightsModule,
    AuthModule,
    AuditLogsModule,
  ],
  controllers: [AdminController, ProviderBookingsController],
  providers: [
    AdminService,
    ProviderStatusPersistenceService,
    ModeratorCreationService,
    RegisteredUserStatusService,
    ModeratorProviderStatusService,
    AdminPasswordResetService,
    BookingInspectionService,
    ContentModerationService,
    { provide: MODERATION_READER, useClass: UnavailableModerationReader },
    {
      provide: BOOKING_INSPECTION_READER,
      useClass: MongoBookingInspectionReader,
    },
  ],
  exports: [
    AdminService,
    ProviderStatusPersistenceService,
    ModeratorCreationService,
    RegisteredUserStatusService,
    ModeratorProviderStatusService,
    AdminPasswordResetService,
    BookingInspectionService,
    ContentModerationService,
  ],
})
export class AdminModule {}
