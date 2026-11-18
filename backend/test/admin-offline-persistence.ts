import { Module } from '@nestjs/common';
import { getModelToken, getConnectionToken } from '@nestjs/mongoose';
import type { TestingModuleBuilder } from '@nestjs/testing';
import { AccountLifecycleService } from '../src/users/account-lifecycle.service';
import { BookingInspectionPersistenceModule } from '../src/admin/booking-inspection-persistence.module';

@Module({
  providers: ['User', 'Airline', 'Hotel', 'FlightBooking', 'HotelBooking'].map(
    (name) => ({
      provide: getModelToken(name),
      useValue: { collection: { name: name.toLowerCase() + 's' } },
    }),
  ),
  exports: ['User', 'Airline', 'Hotel', 'FlightBooking', 'HotelBooking'].map(
    (name) => getModelToken(name),
  ),
})
class OfflineInspectionPersistenceModule {}

// Account status transaction notifications have their own persistence suite.
// These HTTP suites substitute infrastructure, retaining real controllers/guards.
export function isolateAdminPersistence(
  builder: TestingModuleBuilder,
  lifecycle: Pick<AccountLifecycleService, 'notifyAccount'> = {
    notifyAccount: async () => undefined,
  },
) {
  return builder
    .overrideModule(BookingInspectionPersistenceModule)
    .useModule(OfflineInspectionPersistenceModule)
    .useMocker((token) =>
      token === AccountLifecycleService
        ? lifecycle
        : token === getConnectionToken()
          ? {}
          : undefined,
    );
}
