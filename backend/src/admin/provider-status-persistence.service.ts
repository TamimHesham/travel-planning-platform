import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction, AuditTargetType } from '../audit-logs/dto/audit-log.dto';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { UserRole } from '../users/schemas/user.schema';

@Injectable()
export class ProviderStatusPersistenceService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditLogsService,
  ) {}

  async setActive(
    actorId: string,
    type: string,
    providerId: string,
    active: boolean,
  ) {
    if (
      !['hotel', 'airline'].includes(type) ||
      !Types.ObjectId.isValid(providerId)
    )
      throw new BadRequestException('Invalid provider type or ID');
    const id = new Types.ObjectId(providerId);
    const session = await this.connection.startSession();
    try {
      return await session.withTransaction(async () => {
        const collection = this.connection.collection(
          type === 'hotel' ? 'hotels' : 'airlines',
        );
        const provider = await collection.findOne({ _id: id }, { session });
        if (!provider) throw new NotFoundException('Provider not found');
        if ((provider.isActive !== false) === active)
          throw new ConflictException(
            'Provider is already in the requested state',
          );
        const result = await collection.updateOne(
          { _id: id, isActive: active ? false : { $ne: false } },
          { $set: { isActive: active, updatedAt: new Date() } },
          { session },
        );
        if (result.modifiedCount !== 1)
          throw new ConflictException(
            'Provider status changed; retry the operation',
          );
        await this.audit.record(
          {
            actorId,
            action: active ? AuditAction.REACTIVATE : AuditAction.DEACTIVATE,
            targetType:
              type === 'hotel'
                ? AuditTargetType.HOTEL
                : AuditTargetType.AIRLINE,
            targetId: providerId,
          },
          session,
        );
        const moderators = await this.connection
          .collection('users')
          .find(
            {
              role:
                type === 'hotel'
                  ? UserRole.HOTEL_MODERATOR
                  : UserRole.AIRLINE_MODERATOR,
              $or: [
                { assignedProviderId: providerId },
                ...(type === 'airline' ? [{ airlineId: id }] : []),
              ],
            },
            { session, projection: { _id: 1 } },
          )
          .toArray();
        const bookingUsers = await this.connection
          .collection(type === 'hotel' ? 'hotelbookings' : 'flightbookings')
          .distinct(
            'userId',
            {
              status: 'confirmed',
              [type === 'hotel' ? 'hotelId' : 'segments.airlineId']: id,
            },
            { session },
          );
        const recipients = new Set([
          ...moderators.map((u) => String(u._id)),
          ...bookingUsers.map(String),
          ...(provider.moderatorId ? [String(provider.moderatorId)] : []),
        ]);
        if (recipients.size)
          await this.connection.collection('notifications').insertMany(
            [...recipients].map((userId) => ({
              userId: new Types.ObjectId(userId),
              type: active
                ? NotificationType.GENERAL
                : NotificationType.PROVIDER_DEACTIVATED,
              title: `Provider ${active ? 'reactivated' : 'deactivated'}`,
              message: `${provider.name} has been ${active ? 'reactivated' : 'deactivated'}. Existing confirmed bookings remain valid.`,
              isRead: false,
              metadata: { providerType: type, providerId },
              createdAt: new Date(),
              updatedAt: new Date(),
            })),
            { session },
          );
        return { providerType: type, providerId, isActive: active };
      });
    } finally {
      await session.endSession();
    }
  }
}
