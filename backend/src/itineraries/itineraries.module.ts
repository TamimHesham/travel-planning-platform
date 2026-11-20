import { UsersModule } from '../users/users.module';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { AuthModule } from '../auth/auth.module';
import {
  ItinerariesController,
  PublicItinerariesController,
} from './itineraries.controller';
import { ItinerariesService } from './itineraries.service';
import { ExchangeRateService } from './services/exchange-rate.service';
import { ItineraryAuthGuard } from './guards/itinerary-auth.guard';
import { ActivitiesController } from './activities.controller';
import { BudgetsController } from './budgets.controller';
import { TransportCostsController } from './transport-costs.controller';
import { FlightsModule } from '../flights/flights.module';
import { HotelsModule } from '../hotels/hotels.module';
import {
  Itinerary,
  ItinerarySchema,
} from './schemas/itinerary.schema';

@Module({
  imports: [
    AuthModule,
    ReferenceDataModule,
    UsersModule,
    FlightsModule,
    HotelsModule,
    MongooseModule.forFeature([
      { name: Itinerary.name, schema: ItinerarySchema },
    ]),
  ],
  controllers: [
    PublicItinerariesController,
    ItinerariesController,
    ActivitiesController,
    BudgetsController,
    TransportCostsController,
  ],
  providers: [
    ItinerariesService,
    ExchangeRateService,
    ItineraryAuthGuard,
  ],
  exports: [ExchangeRateService],
})
export class ItinerariesModule {}