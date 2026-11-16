import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { ClientSession, Connection } from 'mongoose';
import { Types } from 'mongoose';
import { UserRole, UserStatus } from './schemas/user.schema';
import { NotificationType } from '../notifications/schemas/notification.schema';

@Injectable()
export class AccountLifecycleService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async notifyAccount(
    userId: string,
    suspended: boolean,
    session: ClientSession,
  ) {
    await this.connection.collection('notifications').insertOne(
      {
        userId: new Types.ObjectId(userId),
        type: suspended
          ? NotificationType.ACCOUNT_SUSPENSION
          : NotificationType.GENERAL,
        title: suspended ? 'Account suspended' : 'Account reactivated',
        message: suspended
          ? 'Your account has been suspended. Existing bookings remain valid.'
          : 'Your account has been reactivated. Please log in again.',
        isRead: false,
        metadata: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      { session },
    );
  }

  async deactivate(userId: string, confirmed: boolean) {
    if (confirmed !== true)
      throw new BadRequestException('Explicit confirmation is required');
    const id = new Types.ObjectId(userId);
    const session = await this.connection.startSession();
    try {
      return await session.withTransaction(async () => {
        // This write conflicts with booking confirmation's account fence.
        const account = await this.connection
          .collection('users')
          .findOneAndUpdate(
            { _id: id, role: UserRole.TRAVELER, status: UserStatus.ACTIVE },
            { $inc: { bookingFence: 1 } },
            { session, returnDocument: 'after' },
          );
        if (!account)
          throw new ForbiddenException(
            'Only an active registered user may deactivate their account',
          );
        const now = new Date();
        const flight = await this.connection
          .collection('flightbookings')
          .findOne(
            {
              userId: id,
              status: 'confirmed',
              finalArrivalAtUtc: { $gt: now },
            },
            { session, projection: { _id: 1 } },
          );
        const hotel = await this.connection
          .collection('hotelbookings')
          .findOne(
            { userId: id, status: 'confirmed', checkOut: { $gt: now } },
            { session, projection: { _id: 1 } },
          );
        if (flight || hotel)
          throw new ConflictException(
            'Account deactivation is blocked while you have upcoming or ongoing confirmed bookings',
          );
        await this.connection.collection('users').updateOne(
          { _id: id },
          {
            $set: { status: UserStatus.DELETED, updatedAt: now },
            $inc: { tokenVersion: 1 },
            $unset: {
              refreshTokenHash: '',
              refreshTokenExpiresAt: '',
              lastActivityAt: '',
              passwordResetTokenHash: '',
              passwordResetExpiresAt: '',
            },
          },
          { session },
        );
        await this.connection
          .collection('posts')
          .updateMany(
            { author: id },
            { $set: { isHidden: true, updatedAt: now } },
            { session },
          );
        await this.connection
          .collection('itineraries')
          .updateMany(
            { ownerId: id },
            { $set: { isPublic: false, updatedAt: now } },
            { session },
          );
        return { message: 'Account deactivated successfully' };
      });
    } finally {
      await session.endSession();
    }
  }
}
