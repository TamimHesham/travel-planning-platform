import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { UserStatus } from '../users/schemas/user.schema';

import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  // ==========================================
  // ACC-01: USER REGISTRATION
  // ==========================================

  async register(registerDto: RegisterDto) {
    const {
      firstName,
      lastName,
      email,
      password,
      acceptTerms,
    } = registerDto;

    const normalizedEmail = email.trim().toLowerCase();

    // Check whether the email is already registered
    const existingUser =
      await this.usersService.findByEmail(normalizedEmail);

    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    // Hash password securely
    const passwordHash = await bcrypt.hash(password, 12);

    // Create user in MongoDB
    let user;

    try {
      user = await this.usersService.createUser({
        firstName,
        lastName,
        email: normalizedEmail,
        passwordHash,
        termsAccepted: acceptTerms,
        termsAcceptedAt: new Date(),
      });
    } catch (error) {
      // Handle duplicate email caused by concurrent requests
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException('Email is already registered');
      }

      throw error;
    }

    // Return safe user information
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

  // ==========================================
  // ACC-04: USER LOGIN
  // ACC-05: FAILED LOGIN ATTEMPTS AND LOCKOUT
  // ==========================================

  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;

    // Temporary settings until requirements are confirmed
    const MAX_FAILED_ATTEMPTS = 5;
    const LOCK_DURATION_MS = 15 * 60 * 1000;

    // Step 1: Find user, including password hash
    const user =
      await this.usersService.findByEmailWithPassword(email);

    // Step 2: Reject unknown email
    if (!user) {
      throw new UnauthorizedException(
        'Invalid email or password',
      );
    }

    // Step 3: Reject inactive accounts
    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException(
        'Account is not active',
      );
    }

    // Step 4: Check whether account is locked
if (user.lockedUntil) {
  const now = new Date();

  // Account is still locked
  if (user.lockedUntil > now) {
    throw new UnauthorizedException(
      'Invalid email or password',
    );
  }

  // Lockout has expired: reset the counter
  await this.usersService.resetFailedLoginAttempts(
    user._id.toString(),
  );
}

    // Step 5: Verify password
    const isPasswordValid = await bcrypt.compare(
      password,
      user.passwordHash,
    );

    // Step 6: Handle incorrect password
    if (!isPasswordValid) {
  // Atomically increment failed attempts and apply lockout
  await this.usersService.recordFailedLogin(
    user._id.toString(),
    MAX_FAILED_ATTEMPTS,
    LOCK_DURATION_MS,
  );

  throw new UnauthorizedException(
    'Invalid email or password',
  );
}

    // Step 7: Successful login resets failed attempts
    await this.usersService.resetFailedLoginAttempts(
      user._id.toString(),
    );

    // Step 8: Generate JWT
    const payload = {
      sub: user._id.toString(),
      role: user.role,
    };

    const accessToken =
      await this.jwtService.signAsync(payload);

    // Step 9: Return authentication result
    return {
      accessToken,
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
}