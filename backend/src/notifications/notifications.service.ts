import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import {
  Notification,
  NotificationDocument,
  NotificationType,
} from './schemas/notification.schema';

const PAGE_SIZE = 10;

@Injectable()
export class NotificationsService {
  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
  ) {}

  /** Used by other modules (bookings, flights, payments, admin...). */
  async create(
    userId: string | Types.ObjectId,
    type: NotificationType,
    title: string,
    message: string,
    metadata: Record<string, unknown> = {},
    session?: ClientSession,
  ): Promise<NotificationDocument> {
    const notification = {
      userId: new Types.ObjectId(userId),
      type,
      title,
      message,
      metadata,
    };
    if (!session) return this.notificationModel.create(notification);
    const [created] = await this.notificationModel.create([notification], { session });
    return created;
  }

  async findForUser(userId: string, page = 1) {
    const safePage = Math.max(1, Number(page) || 1);
    const filter = { userId: new Types.ObjectId(userId) };

    const [data, total] = await Promise.all([
      this.notificationModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .exec(),
      this.notificationModel.countDocuments(filter),
    ]);

    return { data, total, page: safePage, pageSize: PAGE_SIZE };
  }

  async unreadCount(userId: string): Promise<{ unread: number }> {
    const unread = await this.notificationModel.countDocuments({
      userId: new Types.ObjectId(userId),
      isRead: false,
    });
    return { unread };
  }

  async markRead(userId: string, id: string): Promise<NotificationDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid notification id');
    }
    const updated = await this.notificationModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { isRead: true },
      { new: true },
    );
    if (!updated) {
      throw new NotFoundException('Notification not found');
    }
    return updated;
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.notificationModel.updateMany(
      { userId: new Types.ObjectId(userId), isRead: false },
      { isRead: true },
    );
    return { updated: result.modifiedCount };
  }
}