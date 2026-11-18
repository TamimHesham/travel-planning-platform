
import { MongooseModule } from '@nestjs/mongoose';
import { Module } from '@nestjs/common';

import { AirlinesController } from './airlines.controller';
import { AirlinesService } from './airlines.service';
import { Airline, AirlineSchema } from './schemas/airline.schema';
import {
  AirlineCancellationPolicy,
  AirlineCancellationPolicySchema,
} from './schemas/airline-cancellation-policy.schema';

import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    AuthModule,
    UsersModule,

    MongooseModule.forFeature([
      {
        name: Airline.name,
        schema: AirlineSchema,
      },
      {
        name: AirlineCancellationPolicy.name,
        schema: AirlineCancellationPolicySchema,
      },
    ]),
  ],
  controllers: [AirlinesController],
  providers: [AirlinesService],
  exports: [AirlinesService],
})
export class AirlinesModule {}
