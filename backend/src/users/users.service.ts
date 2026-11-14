
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import {
  User,
  UserDocument,
  UserRole,
} from './schemas/user.schema';

import {
  Airline,
  AirlineDocument,
} from '../airlines/schemas/airline.schema';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,

    @InjectModel(Airline.name)
    private readonly airlineModel: Model<AirlineDocument>,
  ) {}

  async findByEmail(email: string) {
    return this.userModel
      .findOne({ email: email.toLowerCase().trim() })
      .exec();
  }

  async findByEmailWithPassword(email: string) {
    return this.userModel
      .findOne({ email: email.toLowerCase().trim() })
      .select('+passwordHash')
      .exec();
  }

  async findById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid user ID');
    }

    return this.userModel.findById(id).exec();
  }

  async createUser(userData: Partial<User>) {
    return this.userModel.create(userData);
  }

  // Assign an existing airline to an existing moderator
  async assignModeratorToAirline(
    userId: string,
    airlineId: string,
  ) {
    if (
      !Types.ObjectId.isValid(userId) ||
      !Types.ObjectId.isValid(airlineId)
    ) {
      throw new BadRequestException(
        'Invalid user or airline ID',
      );
    }

    const moderator = await this.userModel
      .findById(userId)
      .exec();

    if (!moderator) {
      throw new NotFoundException('User not found');
    }

    if (moderator.role !== UserRole.MODERATOR) {
      throw new ForbiddenException(
        'Only moderators can be assigned to an airline',
      );
    }

    const airline = await this.airlineModel
      .findById(airlineId)
      .exec();

    if (!airline) {
      throw new NotFoundException('Airline not found');
    }

    moderator.airlineId = airline._id;

    return moderator.save();
  }

  // Record failed login attempts and lock accounts when necessary
  async recordFailedLogin(
    userId: string,
    maxFailedAttempts: number,
    lockDurationMs: number,
  ) {
    const user = await this.userModel
      .findByIdAndUpdate(
        userId,
        {
          $inc: { failedLoginAttempts: 1 },
        },
        { new: true },
      )
      .exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.failedLoginAttempts >= maxFailedAttempts) {
      user.lockedUntil = new Date(
        Date.now() + lockDurationMs,
      );

      await user.save();
    }

    return user;
  }

  async lockAccount(userId: string) {
    const user = await this.userModel
      .findById(userId)
      .exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    user.lockedUntil = new Date(
      Date.now() + 15 * 60 * 1000,
    );

    return user.save();
  }

  async resetFailedLoginAttempts(userId: string) {
    return this.userModel
      .findByIdAndUpdate(
        userId,
        {
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
        { new: true },
      )
      .exec();
  }
}
