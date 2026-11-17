import { Module } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';

import { UsersService } from '../../src/users/users.service';
import { User } from '../../src/users/schemas/user.schema';
import { AdminService } from '../../src/admin/admin.service';
import { ModeratorCreationService } from '../../src/admin/moderator-creation.service';
import { RegisteredUserStatusService } from '../../src/admin/registered-user-status.service';
import { ModeratorProviderStatusService } from '../../src/admin/moderator-provider-status.service';
import { AdminPasswordResetService } from '../../src/admin/admin-password-reset.service';
import { BookingInspectionService } from '../../src/admin/booking-inspection.service';
import { ContentModerationService } from '../../src/admin/content-moderation.service';
import {
  MODERATION_READER,
  UnavailableModerationReader,
} from '../../src/admin/content-moderation.reader';
import {
  BOOKING_INSPECTION_READER,
  UnavailableBookingInspectionReader,
} from '../../src/admin/booking-inspection.reader';

// Tests only: real planning services, mocked owner dependencies, no HTTP routes.
// This does not replace or modify the production AdminModule.
@Module({
  providers: [
    { provide: UsersService, useValue: {} },
    { provide: getModelToken(User.name), useValue: {} },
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
})
export class AdminPlanningTestModule {}