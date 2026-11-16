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
import {
  Itinerary,
  ItinerarySchema,
} from './schemas/itinerary.schema';

@Module({
  imports: [
    AuthModule,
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