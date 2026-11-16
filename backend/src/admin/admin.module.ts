import { AuthModule } from '../auth/auth.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../users/schemas/user.schema';
import { UsersModule } from '../users/users.module';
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
import {
  BOOKING_INSPECTION_READER,
  UnavailableBookingInspectionReader,
} from './booking-inspection.reader';

@Module({
  // ACC-14: Reuse the owner's existing schema. No new account schema or writes.
  imports: [
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    UsersModule,
    AuthModule,
    AuditLogsModule,
  ],
  controllers: [AdminController],
  providers: [
    AdminService,
    ModeratorCreationService,
    RegisteredUserStatusService,
    ModeratorProviderStatusService,
    AdminPasswordResetService,
    BookingInspectionService,
    ContentModerationService,
    { provide: MODERATION_READER, useClass: UnavailableModerationReader },
    {
      provide: BOOKING_INSPECTION_READER,
      useClass: UnavailableBookingInspectionReader,
    },
  ],
  exports: [
    AdminService,
    ModeratorCreationService,
    RegisteredUserStatusService,
    ModeratorProviderStatusService,
    AdminPasswordResetService,
    BookingInspectionService,
    ContentModerationService,
  ],
})
export class AdminModule {}
