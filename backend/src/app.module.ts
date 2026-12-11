import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';

import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { AdminModule } from './admin/admin.module';
import { AirlinesModule } from './airlines/airlines.module';
import { FlightsModule } from './flights/flights.module';
import { FlightBookingsModule } from './flight-bookings/flight-bookings.module';
import { HotelsModule } from './hotels/hotels.module';
import { HotelBookingsModule } from './hotel-bookings/hotel-bookings.module';
import { PaymentsModule } from './payments/payments.module';
import { RefundsModule } from './refunds/refunds.module';
import { ItinerariesModule } from './itineraries/itineraries.module';
import { BlogModule } from './blog/blog.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { ReferenceDataModule } from './reference-data/reference-data.module';
import { CommonModule } from './common/common.module';
import { MailModule } from './mail/mail.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const uri = configService.get<string>('MONGODB_URI');

        if (!uri) {
          throw new Error('MONGODB_URI is missing from .env');
        }

        return {
          uri,
          serverSelectionTimeoutMS: 10000,
        };
      },
    }),

    AuthModule,
    UsersModule,
    AirlinesModule,
    FlightsModule,
    FlightBookingsModule,
    HotelsModule,
    HotelBookingsModule,
    PaymentsModule,
    RefundsModule,
    ItinerariesModule,
    BlogModule,
    NotificationsModule,
    AuditLogsModule,
    ReferenceDataModule,
    // Registered after Flights/Hotels so /flights/reports/* isn't captured by /flights/:id/bookings
    AdminModule,
    CommonModule,
    MailModule,
  ],
})
export class AppModule {}