import {
  Controller,
  Post,
  Body,
  Res,
  HttpCode,
  HttpStatus,
  Get,
  Req,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';

import type { Request, Response } from 'express';
import { SetMetadata } from '@nestjs/common';


import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
  ) {}

  // REGISTER
  @Post('register')
  async register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  // LOGIN
@Post('login')
@HttpCode(HttpStatus.OK)
async login(
  @Body() loginDto: LoginDto,
  @Res({ passthrough: true }) response: Response,
) {
  const result = await this.authService.login(loginDto);

  const isProduction = process.env.NODE_ENV === 'production';

  // Access token: 15 minutes
  response.cookie('access_token', result.accessToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    maxAge: 15 * 60 * 1000,
    path: '/',
  });

  // Refresh token: 7 days
  response.cookie('refresh_token', result.refreshToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });

  return {
    message: 'Login successful',
    user: result.user,
  };
}

  // LOGOUT
@Post('logout')
@HttpCode(HttpStatus.OK)
async logout(
  @Req() request: Request,
  @Res({ passthrough: true }) response: Response,
) {
  const refreshToken = request.cookies?.refresh_token;

  // Revoke the refresh token in MongoDB
  if (refreshToken && typeof refreshToken === 'string') {
    await this.usersService.revokeRefreshTokenByValue(refreshToken);
  }

  const isProduction = process.env.NODE_ENV === 'production';

  // Clear access-token cookie
  response.clearCookie('access_token', {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
  });

  // Clear refresh-token cookie
  response.clearCookie('refresh_token', {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/api/auth',
  });

  return {
    message: 'Logout successful',
  };
}

  // FORGOT PASSWORD
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  // RESET PASSWORD
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(
      dto.token,
      dto.newPassword,
    );
  }

  // GET CURRENT AUTHENTICATED USER
 @Get('me')
@SetMetadata('allowPasswordChange', true)
@UseGuards(JwtAuthGuard)
async getCurrentUser(@Req() req: Request) {
  const userId = (
    req as Request & {
      user: { userId: string };
    }
  ).user.userId;

  const user = await this.usersService.findById(userId);

  if (!user) {
    throw new UnauthorizedException('User not found');
  }

  return {
    id: user._id.toString(),
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role: user.role,
    status: user.status,
    assignedProviderId: user.assignedProviderId ?? null,
    mustChangePassword: user.mustChangePassword ?? false,
  };
}
  // REFRESH SESSION
@Post('refresh')
@HttpCode(HttpStatus.OK)
async refreshSession(
  @Req() request: Request,
  @Res({ passthrough: true }) response: Response,
) {
  const refreshToken = request.cookies?.refresh_token;

  if (!refreshToken || typeof refreshToken !== 'string') {
    throw new UnauthorizedException('Refresh token required');
  }

  const result = await this.authService.refreshSession(refreshToken);

  const isProduction = process.env.NODE_ENV === 'production';

  // Replace the access-token cookie
  response.cookie('access_token', result.accessToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    maxAge: 15 * 60 * 1000,
    path: '/',
  });

  // Replace the refresh-token cookie
  response.cookie('refresh_token', result.refreshToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });

  return {
    message: 'Session refreshed successfully',
  };
}
}