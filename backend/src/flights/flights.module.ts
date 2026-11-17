import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FlightsController } from './flights.controller';
import { FlightsService } from './flights.service';
import { AuthModule } from '../auth/auth.module';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { UsersModule } from '../users/users.module';
import { AirlinesModule } from '../airlines/airlines.module';
import { FlightBookingsModule } from '../flight-bookings/flight-bookings.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RefundsModule } from '../refunds/refunds.module';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import {
  Airport,
  AirportSchema,
} from '../reference-data/schemas/airport.schema';
import { Flight, FlightSchema } from './schemas/flight.schema';

@Module({
  imports: [
    AuthModule,
    ReferenceDataModule,
    UsersModule,
    AirlinesModule,
    FlightBookingsModule,
    NotificationsModule,
    RefundsModule,
    MongooseModule.forFeature([
      {
        name: Airline.name,
        schema: AirlineSchema,
      },
      {
        name: Flight.name,
        schema: FlightSchema,
      },
      {
        name: Airport.name,
        schema: AirportSchema,
      },
    ]),
  ],
  controllers: [FlightsController],
  providers: [FlightsService],
  exports: [FlightsService],
})
export class FlightsModule {}
