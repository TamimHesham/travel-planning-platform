import {
  Injectable,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

import { generateRefreshToken } from './utils/refresh-token.util';
import { UsersService } from '../users/users.service';
import { UserRole, UserStatus } from '../users/schemas/user.schema';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  // REGISTER
  async register(registerDto: RegisterDto) {
    const {
      firstName,
      lastName,
      email,
      password,
      acceptTerms,
    } = registerDto;

    const normalizedEmail = email.toLowerCase().trim();

    const existingUser =
      await this.usersService.findByEmail(normalizedEmail);

    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(password, 12);

   const user = await this.usersService.createUser({
  firstName: firstName.trim(),
  lastName: lastName.trim(),
  email: normalizedEmail,
  passwordHash,
  termsAccepted: acceptTerms,
  termsAcceptedAt: new Date(),
});

    return {
      message: 'Registration successful',
      user: {
        id: user._id.toString(),
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
        status: user.status,
      },
    };
  }

 async login(loginDto: LoginDto) {
  const email = loginDto.email.trim().toLowerCase();

  const user = await this.usersService.findByEmailWithPassword(email);

  if (!user) {
    throw new UnauthorizedException('Invalid email or password');
  }

  if (user.status === UserStatus.SUSPENDED) {
    throw new UnauthorizedException('Account suspended');
  }

  if (user.status !== UserStatus.ACTIVE) {
    throw new UnauthorizedException('Invalid email or password');
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new UnauthorizedException(
      'Account temporarily locked. Please try again later.',
    );
  }

  const validPassword = await bcrypt.compare(
    loginDto.password,
    user.passwordHash,
  );

  if (!validPassword) {
    const updatedUser = await this.usersService.recordFailedLogin(
      user._id.toString(),
    );

    if (
      updatedUser?.lockedUntil &&
      updatedUser.lockedUntil > new Date()
    ) {
      throw new UnauthorizedException(
        'Account temporarily locked. Please try again later.',
      );
    }

    throw new UnauthorizedException('Invalid email or password');
  }

  await this.usersService.resetFailedLoginAttempts(
    user._id.toString(),
  );

  const accessToken = await this.jwtService.signAsync(
    {
      sub: user._id.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion ?? 0,
    },
    { expiresIn: '15m' },
  );

  const refreshToken = generateRefreshToken();

  await this.usersService.saveRefreshToken(
    user._id.toString(),
    refreshToken,
  );

  return {
    accessToken,
    refreshToken,
    user: {
      id: user._id.toString(),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
      status: user.status,
      mustChangePassword: user.mustChangePassword ?? false,
    },
  };
}

  async forgotPassword(email: string) {
  const resetToken =
    await this.usersService.createPasswordResetToken(email);

  if (resetToken) {
    // TODO: Send the reset token through an email service.
    // Never log or return the raw token.
  }

  return {
    message:
      'If an account exists with this email, password reset instructions will be sent.',
  };
}

async resetPassword(token: string, newPassword: string) {
  return this.usersService.resetPassword(token, newPassword);
}
async refreshSession(refreshToken: string) {
  if (
    !refreshToken ||
    !/^[a-f0-9]{64}$/.test(refreshToken)
  ) {
    throw new UnauthorizedException('Invalid refresh token');
  }

  // 1. Identify the user from the stored token hash
  const user = await this.usersService.findUserByRefreshToken(
    refreshToken,
  );

  if (!user) {
    throw new UnauthorizedException(
      'Invalid or expired refresh token',
    );
  }

  // 2. Generate a replacement refresh token
  const newRefreshToken = generateRefreshToken();

  // 3. Atomically rotate the refresh token
  const rotated = await this.usersService.rotateRefreshToken(
    user._id.toString(),
    refreshToken,
    newRefreshToken,
  );

  if (!rotated) {
    throw new UnauthorizedException(
      'Refresh session expired or invalid',
    );
  }

  // 4. Generate a new access token
  const accessToken = await this.jwtService.signAsync(
    {
      sub: user._id.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion ?? 0,
    },
    {
      expiresIn: '15m',
    },
  );

  return {
    accessToken,
    refreshToken: newRefreshToken,
  };
}
}