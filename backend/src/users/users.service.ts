import { AccountLifecycleService } from './account-lifecycle.service';
import { Airline } from '../airlines/schemas/airline.schema';
import {

    NotFoundException,

  BadRequestException,

  UnauthorizedException,

  ForbiddenException,

  ConflictException,

} from '@nestjs/common';



import { hashRefreshToken } from '../auth/utils/refresh-token.util';

import { Types } from 'mongoose';

import { randomBytes, createHash } from 'node:crypto';

import { ChangePasswordDto } from './dto/change-password.dto';

import * as bcrypt from 'bcrypt';

import { Injectable } from '@nestjs/common';

import { InjectConnection, InjectModel } from '@nestjs/mongoose';

import { ClientSession, Model } from 'mongoose';

import { UpdateProfileDto } from './dto/update-profile.dto';

import { CreateModeratorDto } from '../admin/dto/create-moderator.dto';



import { User,UserRole,  UserDocument, UserStatus } from './schemas/user.schema';



@Injectable()

export class UsersService {

  constructor(
    @InjectConnection() private readonly connection: import('mongoose').Connection,
    private readonly lifecycle: AccountLifecycleService,

    @InjectModel(User.name)

    private readonly userModel: Model<User>,

    @InjectModel(Airline.name)
    private readonly airlineModel: Model<Airline>,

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

async updateProfile(userId: string, dto: UpdateProfileDto) {

  if (!Types.ObjectId.isValid(userId)) {

    throw new NotFoundException('User not found');

  }



  const updateData: Partial<{

    firstName: string;

    lastName: string;

    phoneNumber: string;

    preferredCurrency: string;

  }> = {};



  if (dto.firstName !== undefined) {

    updateData.firstName = dto.firstName;

  }



  if (dto.lastName !== undefined) {

    updateData.lastName = dto.lastName;

  }



  if (dto.phoneNumber !== undefined) {

    updateData.phoneNumber = dto.phoneNumber;

  }



  if (dto.preferredCurrency !== undefined) {

    const supported = await this.connection.collection('countries').findOne({ currency: dto.preferredCurrency }, { projection: { _id: 1 } });
    if (!supported) throw new BadRequestException('Preferred currency is not supported by the reference dataset');
    updateData.preferredCurrency = dto.preferredCurrency;

  }



  const user = await this.userModel

    .findByIdAndUpdate(

      userId,

      { $set: updateData },

      {

        new: true,

        runValidators: true,

      },

    )

    .select(

      'firstName lastName email phoneNumber preferredCurrency role status',

    );



  if (!user) {

    throw new NotFoundException('User not found');

  }



  return user;

}


async changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
) {
  const user = await this.userModel
    .findById(userId)
    .select('+passwordHash');

  if (!user) {
    throw new NotFoundException('User not found');
  }

  const validPassword = await bcrypt.compare(
    currentPassword,
    user.passwordHash,
  );

  if (!validPassword) {
    throw new BadRequestException('Current password is incorrect');
  }

  if (await bcrypt.compare(newPassword, user.passwordHash)) {
    throw new BadRequestException(
      'New password must be different from the current password',
    );
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);

  const updated = await this.userModel.findOneAndUpdate(
    {
      _id: userId,
      status: UserStatus.ACTIVE,
      passwordHash: user.passwordHash,
    },
    {
      $set: {
        passwordHash,
        mustChangePassword: false,
      },
      $inc: { tokenVersion: 1 },
      $unset: {
        refreshTokenHash: '',
        refreshTokenExpiresAt: '',
        lastActivityAt: '',
        passwordResetTokenHash: '',
        passwordResetExpiresAt: '',
      },
    },
    { new: true },
  );

  if (!updated) {
    throw new UnauthorizedException(
      'Account or password changed. Please log in again.',
    );
  }

  return {
    message: 'Password changed successfully. Please log in again.',
  };
}


async deactivateAccount(userId: string, confirmed: boolean) {
  return this.lifecycle.deactivate(userId, confirmed);
}

async findAllUsers(

  page: number = 1,

  limit: number = 10,

  search?: string,

  role?: UserRole,

  status?: UserStatus,

) {

  page = Math.max(1, Math.floor(page));

  limit = 10;



  const skip = (page - 1) * limit;



  const filter: any = {};



  // Search by first name, last name, or email

  if (search && search.trim()) {

    const escapedSearch = search

      .trim()

      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');



    const searchRegex = new RegExp(escapedSearch, 'i');



    filter.$or = [

      { firstName: searchRegex },

      { lastName: searchRegex },

      { email: searchRegex },

    ];

  }



  // Filter by user role

  if (role) {

    filter.role = role;

  }



  // Filter by account status

  if (status) {

    filter.status = status;

  }



  const [users, total] = await Promise.all([

    this.userModel

      .find(filter)

      .select(

        'firstName lastName email role status assignedProviderId createdAt updatedAt',

      )

      .sort({ createdAt: -1, _id: -1 })

      .skip(skip)

      .limit(limit)

      .lean(),



    this.userModel.countDocuments(filter),

  ]);



  return {

    data: users.map((user) => ({

      id: user._id.toString(),

      firstName: user.firstName,

      lastName: user.lastName,

      email: user.email,

      role: user.role,

      status: user.status,

      assignedProviderId: user.assignedProviderId ?? null,

      createdAt: user.createdAt,

      updatedAt: user.updatedAt,

    })),



    pagination: {

      page,

      limit,

      total,

      totalPages: Math.ceil(total / limit),

    },

  };

}

async findUserByIdForAdmin(userId: string) {

  // Validate MongoDB ObjectId

  if (!Types.ObjectId.isValid(userId)) {

    throw new BadRequestException('Invalid user ID');

  }



  const user = await this.userModel

    .findById(userId)

    .select(

      'firstName lastName email role status createdAt updatedAt'

    )

    .lean();



  if (!user) {

    throw new NotFoundException('User not found');

  }



  return {

    id: user._id.toString(),

    firstName: user.firstName,

    lastName: user.lastName,

    email: user.email,

    role: user.role,

    status: user.status,

    createdAt: user.createdAt,

    updatedAt: user.updatedAt,

  };

}

async suspendUser(userId: string, session?: ClientSession) {
  if (!Types.ObjectId.isValid(userId)) {
    throw new BadRequestException('Invalid user ID');
  }

  const user = await this.userModel
    .findById(userId)
    .session(session ?? null);

  if (!user) {
    throw new NotFoundException('User not found');
  }

  if (user.role === UserRole.ADMIN) {
    throw new ForbiddenException(
      'Administrator accounts cannot be suspended',
    );
  }

  if (user.status === UserStatus.DELETED) {
    throw new BadRequestException(
      'Deleted accounts cannot be suspended',
    );
  }

  if (user.status === UserStatus.SUSPENDED) {
    throw new BadRequestException('Account is already suspended');
  }

  const updatedUser = await this.userModel.findOneAndUpdate(
    {
      _id: userId,
      role: { $ne: UserRole.ADMIN },
      status: UserStatus.ACTIVE,
    },
    {
      $set: { status: UserStatus.SUSPENDED },
      $inc: { tokenVersion: 1 },
      $unset: {
        refreshTokenHash: '',
        refreshTokenExpiresAt: '',
        lastActivityAt: '',
        passwordResetTokenHash: '',
        passwordResetExpiresAt: '',
      },
    },
    {
      new: true,
      ...(session ? { session } : {}),
    },
  );

  if (!updatedUser) {
    throw new BadRequestException('Account could not be suspended');
  }

  return {
    message: 'User account suspended successfully',
    userId: updatedUser.id,
    status: updatedUser.status,
  };
}

async reactivateUser(userId: string, session?: ClientSession) {
  if (!Types.ObjectId.isValid(userId)) {
    throw new BadRequestException('Invalid user ID');
  }

  const user = await this.userModel
    .findById(userId)
    .session(session ?? null);

  if (!user) {
    throw new NotFoundException('User not found');
  }

  if (user.status === UserStatus.DELETED) {
    throw new BadRequestException(
      'Deleted accounts cannot be reactivated',
    );
  }

  if (user.status === UserStatus.ACTIVE) {
    throw new BadRequestException('Account is already active');
  }

  const updatedUser = await this.userModel.findOneAndUpdate(
    {
      _id: userId,
      status: UserStatus.SUSPENDED,
    },
    {
      $set: {
        status: UserStatus.ACTIVE,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      $inc: { tokenVersion: 1 },
      $unset: {
        refreshTokenHash: '',
        refreshTokenExpiresAt: '',
        lastActivityAt: '',
        passwordResetTokenHash: '',
        passwordResetExpiresAt: '',
      },
    },
    {
      new: true,
      ...(session ? { session } : {}),
    },
  );

  if (!updatedUser) {
    throw new BadRequestException('Account could not be reactivated');
  }

  return {
    message: 'User account reactivated successfully',
    userId: updatedUser.id,
    status: updatedUser.status,
  };
}

async createModerator(
  dto: CreateModeratorDto,
  session?: ClientSession,
) {
  const email = dto.email.trim().toLowerCase();

  if (
    dto.role !== UserRole.HOTEL_MODERATOR &&
    dto.role !== UserRole.AIRLINE_MODERATOR
  ) {
    throw new BadRequestException(
      'Role must be hotel_moderator or airline_moderator',
    );
  }

  if (!Types.ObjectId.isValid(dto.assignedProviderId)) {
    throw new BadRequestException('Invalid provider ID');
  }

  const provider = await this.connection.collection(dto.role === UserRole.HOTEL_MODERATOR ? 'hotels' : 'airlines')
    .findOne({ _id: new Types.ObjectId(dto.assignedProviderId) }, { session });
  if (!provider) throw new NotFoundException('Assigned provider not found');

  const existingUser = await this.userModel
    .findOne({ email })
    .session(session ?? null);

  if (existingUser) {
    throw new ConflictException('Email is already registered');
  }

  const passwordHash = await bcrypt.hash(
    dto.temporaryPassword,
    12,
  );

  const moderator = new this.userModel({
    firstName: dto.firstName.trim(),
    lastName: dto.lastName.trim(),
    email,
    passwordHash,
    role: dto.role,
    status: UserStatus.ACTIVE,
    assignedProviderId: dto.assignedProviderId,
    ...(dto.role === UserRole.AIRLINE_MODERATOR ? { airlineId: new Types.ObjectId(dto.assignedProviderId) } : {}),
    mustChangePassword: true,
    failedLoginAttempts: 0,
    tokenVersion: 0,
  });

  await moderator.save(session ? { session } : {});

  return {
    message: 'Moderator created successfully',
    moderator: {
      id: moderator._id.toString(),
      firstName: moderator.firstName,
      lastName: moderator.lastName,
      email: moderator.email,
      role: moderator.role,
      status: moderator.status,
      assignedProviderId: moderator.assignedProviderId,
      mustChangePassword: moderator.mustChangePassword,
    },
  };
}

async createPasswordResetToken(email: string) {

  const normalizedEmail = email.trim().toLowerCase();



  const user = await this.userModel.findOne({

    email: normalizedEmail,

    status: UserStatus.ACTIVE,

  });



  // Do not reveal whether an email exists in our database.

  if (!user) {

    return null;

  }



  // Generate a cryptographically secure random token.

  const resetToken = randomBytes(32).toString('hex');



  // Store only the SHA-256 hash.

  const tokenHash = createHash('sha256')

    .update(resetToken)

    .digest('hex');



  // Token expires after 15 minutes.

  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);



  const result = await this.userModel.updateOne(

    {

      _id: user._id,

      status: UserStatus.ACTIVE,

    },

    {

      $set: {

        passwordResetTokenHash: tokenHash,

        passwordResetExpiresAt: expiresAt,

      },

    },

  );



  if (result.modifiedCount !== 1) {

    return null;

  }



  // Raw token must only be used for delivery to the user.

  return resetToken;

}

async resetPassword(token: string, newPassword: string) {
  const tokenHash = createHash('sha256')
    .update(token)
    .digest('hex');

  const passwordHash = await bcrypt.hash(newPassword, 12);

  const user = await this.userModel.findOneAndUpdate(
    {
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
      status: UserStatus.ACTIVE,
    },
    {
      $set: {
        passwordHash,
        mustChangePassword: false,
      },
      $inc: { tokenVersion: 1 },
      $unset: {
        refreshTokenHash: '',
        refreshTokenExpiresAt: '',
        lastActivityAt: '',
        passwordResetTokenHash: '',
        passwordResetExpiresAt: '',
      },
    },
    { new: true },
  );

  if (!user) {
    throw new BadRequestException('Invalid or expired password reset token');
  }

  return {
    message: 'Password reset successfully. Please log in again.',
  };
}

async adminResetPassword(
  userId: string,
  session?: ClientSession,
  adminChosenPassword?: string,
) {
  if (!Types.ObjectId.isValid(userId)) {
    throw new BadRequestException('Invalid user ID');
  }

  const user = await this.userModel
    .findById(userId)
    .session(session ?? null);

  if (!user) {
    throw new NotFoundException('User not found');
  }

  if (user.status === UserStatus.DELETED) {
    throw new BadRequestException(
      'Cannot reset the password of a deleted account',
    );
  }

  if (user.role === UserRole.ADMIN) {
    throw new BadRequestException(
      'Administrator passwords cannot be reset through this endpoint',
    );
  }

  const temporaryPassword = adminChosenPassword ??
    `Tmp9!${randomBytes(18).toString('base64url')}`;

  const passwordHash = await bcrypt.hash(temporaryPassword, 12);

  const updatedUser = await this.userModel.findOneAndUpdate(
    {
      _id: userId,
      status: { $ne: UserStatus.DELETED },
      role: { $ne: UserRole.ADMIN },
    },
    {
      $set: {
        passwordHash,
        mustChangePassword: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      $inc: { tokenVersion: 1 },
      $unset: {
        refreshTokenHash: '',
        refreshTokenExpiresAt: '',
        lastActivityAt: '',
        passwordResetTokenHash: '',
        passwordResetExpiresAt: '',
      },
    },
    {
      new: true,
      ...(session ? { session } : {}),
    },
  );

  if (!updatedUser) {
    throw new BadRequestException('Account could not be updated');
  }

  return {
    message: 'Password reset successfully',
    userId: updatedUser.id,
    temporaryPassword,
    mustChangePassword: true,
  };
}


// Retrieve the stored refresh-token information

async findUserWithRefreshToken(userId: string) {

  if (!Types.ObjectId.isValid(userId)) {

    return null;

  }



  return this.userModel

    .findById(userId)

    .select(

      '+refreshTokenHash +refreshTokenExpiresAt +lastActivityAt',

    );

}

async saveRefreshToken(
  userId: string,
  refreshToken: string,
): Promise<void> {
  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000,
  );

  await this.userModel.findByIdAndUpdate(userId, {
    $set: {
      refreshTokenHash: hashRefreshToken(refreshToken),
      refreshTokenExpiresAt: expiresAt,
      lastActivityAt: new Date(),
    },
  });
}

// Revoke the stored refresh token

async revokeRefreshToken(userId: string): Promise<void> {

  if (!Types.ObjectId.isValid(userId)) {

    return;

  }



  await this.userModel.findByIdAndUpdate(userId, {

    $unset: {

      refreshTokenHash: '',

      refreshTokenExpiresAt: '',

      lastActivityAt: '',

    },

  });

}

async rotateRefreshToken(

  userId: string,

  oldRefreshToken: string,

  newRefreshToken: string,

): Promise<boolean> {

  if (!Types.ObjectId.isValid(userId)) {

    return false;

  }



  const now = new Date();



  const inactivityCutoff = new Date(

    now.getTime() - 30 * 60 * 1000,

  );



  const newExpiration = new Date(

    now.getTime() + 7 * 24 * 60 * 60 * 1000,

  );



  const result = await this.userModel.updateOne(

    {

      _id: userId,

      status: UserStatus.ACTIVE,

      refreshTokenHash: hashRefreshToken(oldRefreshToken),

      refreshTokenExpiresAt: { $gt: now },

      lastActivityAt: { $gt: inactivityCutoff },

    },

    {

      $set: {

        refreshTokenHash: hashRefreshToken(newRefreshToken),

        refreshTokenExpiresAt: newExpiration,

        lastActivityAt: now,

      },

    },

  );



  return result.modifiedCount === 1;

}

async findUserByRefreshToken(refreshToken: string) {

  if (

    typeof refreshToken !== 'string' ||

    !/^[a-f0-9]{64}$/.test(refreshToken)

  ) {

    return null;

  }



  return this.userModel

    .findOne({

      refreshTokenHash: hashRefreshToken(refreshToken),

      status: UserStatus.ACTIVE,

      refreshTokenExpiresAt: { $gt: new Date() },

    })

    .select(

      '+refreshTokenHash +refreshTokenExpiresAt +lastActivityAt',

    );

}

async revokeRefreshTokenByValue(

  refreshToken: string,

): Promise<void> {

  if (

    typeof refreshToken !== 'string' ||

    !/^[a-f0-9]{64}$/.test(refreshToken)

  ) {

    return;

  }



  await this.userModel.updateOne(

    {

      refreshTokenHash: hashRefreshToken(refreshToken),

    },

    {

      $unset: {

        refreshTokenHash: '',

        refreshTokenExpiresAt: '',

        lastActivityAt: '',

      },

      $inc: {

        tokenVersion: 1,

      },

    },

  );

}

async updateLastActivity(userId: string): Promise<boolean> {

  if (!Types.ObjectId.isValid(userId)) {

    return false;

  }



  const now = new Date();

  const inactivityCutoff = new Date(

    now.getTime() - 30 * 60 * 1000,

  );



  const result = await this.userModel.updateOne(

    {

      _id: userId,

      status: UserStatus.ACTIVE,

      lastActivityAt: { $gt: inactivityCutoff },

    },

    {

      $set: {

        lastActivityAt: now,

      },

    },

  );



  return result.matchedCount === 1;

}


  async assignModeratorToAirline(
    userId: string,
    airlineId: string,
  ) {
    if (
      !Types.ObjectId.isValid(userId) ||
      !Types.ObjectId.isValid(airlineId)
    ) {
      throw new BadRequestException('Invalid user or airline ID');
    }

    const moderator = await this.userModel.findById(userId).exec();

    if (!moderator) {
      throw new NotFoundException('User not found');
    }

    if (moderator.role !== UserRole.AIRLINE_MODERATOR) {
      throw new ForbiddenException(
        'Only airline moderators can be assigned to an airline',
      );
    }

    const airline = await this.airlineModel.findById(airlineId).exec();

    if (!airline) {
      throw new NotFoundException('Airline not found');
    }

    const updated = await this.userModel.findOneAndUpdate(
      {
        _id: userId,
        role: UserRole.AIRLINE_MODERATOR,
        status: { $ne: UserStatus.DELETED },
      },
      {
        $set: {
          airlineId: airline._id,
          assignedProviderId: airline._id.toString(),
        },
        $inc: { tokenVersion: 1 },
        $unset: {
          refreshTokenHash: '',
          refreshTokenExpiresAt: '',
          lastActivityAt: '',
        },
      },
      { new: true },
    );

    if (!updated) {
      throw new BadRequestException('Moderator could not be updated');
    }

    return {
      id: updated._id.toString(),
      firstName: updated.firstName,
      lastName: updated.lastName,
      email: updated.email,
      role: updated.role,
      status: updated.status,
      airlineId: updated.airlineId,
      assignedProviderId: updated.assignedProviderId,
    };
  }
}
