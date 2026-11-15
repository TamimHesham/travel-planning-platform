import { Module, forwardRef } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { RolesGuard } from './guards/roles.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { UsersModule } from '../users/users.module';
import { JwtCookieAuthGuard } from './guards/jwt-cookie-auth.guard';

@Module({
  imports: [
    forwardRef(() => UsersModule),

    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = configService.get<string>('JWT_SECRET');

        if (!secret) {
          throw new Error('JWT_SECRET is missing from .env');
        }

        return {
          secret,
          signOptions: {
            expiresIn: 3600,
          },
        };
      },
    }),
  ],

  controllers: [AuthController],
  providers: [AuthService, JwtCookieAuthGuard, JwtAuthGuard, RolesGuard],
  exports: [JwtModule, JwtCookieAuthGuard, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
