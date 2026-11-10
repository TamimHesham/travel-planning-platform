
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';

import {
  ItinerariesController,
  PublicItinerariesController,
} from './itineraries.controller';
import { ItinerariesService } from './itineraries.service';
import { ExchangeRateService } from './services/exchange-rate.service';
import { ItineraryAuthGuard } from './guards/itinerary-auth.guard';

import {
  Itinerary,
  ItinerarySchema,
} from './schemas/itinerary.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Itinerary.name, schema: ItinerarySchema },
    ]),
    JwtModule.register({}),
  ],
  controllers: [
  PublicItinerariesController,
  ItinerariesController,
],
  providers: [
    ItinerariesService,
    ExchangeRateService,
    ItineraryAuthGuard,
  ],
  exports: [ExchangeRateService],
})
export class ItinerariesModule {}
