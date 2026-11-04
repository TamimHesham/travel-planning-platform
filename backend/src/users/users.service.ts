import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import { User, UserDocument, UserStatus } from './schemas/user.schema';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<User>,
  ) {}

  // Find a user by email
  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel
      .findOne({ email: email.trim().toLowerCase() })
      .exec();
  }

  // Find a user by email, including their password hash
  // Only use this method inside authentication logic
  async findByEmailWithPassword(
    email: string,
  ): Promise<UserDocument | null> {
    return this.userModel
      .findOne({ email: email.trim().toLowerCase() })
      .select('+passwordHash')
      .exec();
  }

  // Find a user by MongoDB ID
  async findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  // Create a new user with Terms and Privacy consent
  async createUser(data: {
    firstName: string;
    lastName: string;
    email: string;
    passwordHash: string;
    termsAccepted: boolean;
    termsAcceptedAt: Date;
  }): Promise<UserDocument> {
    const user = new this.userModel({
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email.trim().toLowerCase(),
      passwordHash: data.passwordHash,
      termsAccepted: data.termsAccepted,
      termsAcceptedAt: data.termsAcceptedAt,
    });

    return user.save();
  }
  // ACC-05: Record a failed login attempt
async recordFailedLogin(
  userId: string,
  maxAttempts = 5,
  lockDurationMs = 15 * 60 * 1000,
) {
  const now = new Date();

  return this.userModel.findOneAndUpdate(
    {
      _id: userId,
      status: UserStatus.ACTIVE,
      $or: [
        { lockedUntil: null },
        { lockedUntil: { $exists: false } },
        { lockedUntil: { $lte: now } },
      ],
    },
    [
      {
        $set: {
          failedLoginAttempts: {
            $add: [
              {
                $cond: [
                  {
                    $and: [
                      { $ne: ['$lockedUntil', null] },
                      { $lte: ['$lockedUntil', now] },
                    ],
                  },
                  0,
                  { $ifNull: ['$failedLoginAttempts', 0] },
                ],
              },
              1,
            ],
          },
        },
      },
      {
        $set: {
          lockedUntil: {
            $cond: [
              { $gte: ['$failedLoginAttempts', maxAttempts] },
              new Date(now.getTime() + lockDurationMs),
              null,
            ],
          },
        },
      },
       ],
    {
      new: true,
      updatePipeline: true,
    },
  );
}

// ACC-05: Temporarily lock an account
async lockAccount(userId: string, lockedUntil: Date) {
  return this.userModel.findByIdAndUpdate(
    userId,
    {
      $set: { lockedUntil },
    },
    { new: true },
  );
}

// ACC-05: Reset failed login attempts
async resetFailedLoginAttempts(userId: string) {
  return this.userModel.findByIdAndUpdate(
    userId,
    {
      $set: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    },
    { new: true },
  );
}
}