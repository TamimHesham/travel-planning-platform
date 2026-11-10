
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { ItinerariesController } from './itineraries.controller';
import { ItinerariesService } from './itineraries.service';
import { ExchangeRateService } from './services/exchange-rate.service';

import {
  Itinerary,
  ItinerarySchema,
} from './schemas/itinerary.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Itinerary.name, schema: ItinerarySchema },
    ]),
  ],
  controllers: [ItinerariesController],
  providers: [
    ItinerariesService,
    ExchangeRateService,
  ],
  exports: [ExchangeRateService],
})
export class ItinerariesModule {}
