import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ReferenceDataController } from './reference-data.controller';
import { ReferenceDataService } from './reference-data.service';
import {
  Airport,
  AirportSchema,
} from './schemas/airport.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: Airport.name,
        schema: AirportSchema,
      },
    ]),
  ],
  controllers: [ReferenceDataController],
  providers: [ReferenceDataService],
  exports: [ReferenceDataService],
})
export class ReferenceDataModule {}
