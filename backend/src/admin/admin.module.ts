import { BlogModule } from '../blog/blog.module';
import { AirlinesModule } from '../airlines/airlines.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OwnerModerationReader } from './content-moderation.owner-reader';
import { ContentModerationController } from './content-moderation.controller';
import { AuthModule } from '../auth/auth.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { Module } from '@nestjs/common';
import { ProviderStatusPersistenceService } from './provider-status-persistence.service';
import { ProviderBookingsController } from './provider-bookings.controller';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { MongoBookingInspectionReader } from './mongo-booking-inspection.reader';
import { BookingInspectionPersistenceModule } from './booking-inspection-persistence.module';
import { UsersModule } from '../users/users.module';
import { ModeratorCreationService } from './moderator-creation.service';
import { RegisteredUserStatusService } from './registered-user-status.service';
import { ModeratorProviderStatusService } from './moderator-provider-status.service';
import { AdminPasswordResetService } from './admin-password-reset.service';
import { BookingInspectionService } from './booking-inspection.service';
import { ContentModerationService } from './content-moderation.service';
import { MODERATION_READER } from './content-moderation.reader';
import { BOOKING_INSPECTION_READER } from './booking-inspection.reader';

@Module({
  // ACC-14: Reuse the owner's existing schema. No new account schema or writes.
  imports: [
    BookingInspectionPersistenceModule,
    UsersModule,
    BlogModule,
    AirlinesModule,
    NotificationsModule,
    AuthModule,
    AuditLogsModule,
  ],
  controllers: [
    AdminController,
    ProviderBookingsController,
    ContentModerationController,
  ],
  providers: [
    AdminService,
    ProviderStatusPersistenceService,
    ModeratorCreationService,
    RegisteredUserStatusService,
    ModeratorProviderStatusService,
    AdminPasswordResetService,
    BookingInspectionService,
    ContentModerationService,
    { provide: MODERATION_READER, useClass: OwnerModerationReader },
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
