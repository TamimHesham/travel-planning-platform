import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { ClientSession, Connection } from 'mongoose';
import { BlogService } from './blog.service';
import { CommentsService } from './comments.service';
import { PostStatus } from './schemas/post.schema';
import { ReportTargetType } from './schemas/report.schema';

const targets = {
  post: { collection: 'posts', author: 'author' },
  comment: { collection: 'comments', author: 'author' },
  review: { collection: 'hotelreviews', author: 'userId' },
  itinerary: { collection: 'itineraries', author: 'ownerId' },
} as const;

@Injectable()
export class ModeratedContentStore {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly blog: BlogService,
    private readonly comments: CommentsService,
  ) {}

  async find(type: ReportTargetType, id: string, publiclyVisible = false) {
    const { collection, author } = targets[type];
    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (publiclyVisible) {
      filter.isHidden = { $ne: true };
      if (type === ReportTargetType.POST) filter.status = PostStatus.PUBLISHED;
      if (type === ReportTargetType.ITINERARY) filter.isPublic = true;
    }
    const item = await this.connection.collection(collection).findOne(filter, {
      projection: { [author]: 1, isHidden: 1, post: 1 },
    });
    if (!item) return null;
    if (
      publiclyVisible &&
      type === ReportTargetType.COMMENT &&
      !(await this.find(ReportTargetType.POST, String(item.post), true))
    )
      return null;
    return { authorId: String(item[author]), hidden: item.isHidden === true };
  }

  async moderate(
    type: ReportTargetType,
    id: string,
    hide: boolean,
    session: ClientSession,
  ) {
    if (type === ReportTargetType.POST) {
      return hide
        ? this.blog.adminHidePost(id, session)
        : this.blog.adminDeletePost(id, session);
    }
    if (type === ReportTargetType.COMMENT) {
      return hide
        ? this.comments.adminHide(id, session)
        : this.comments.adminDelete(id, session);
    }

    const collection = this.connection.collection(targets[type].collection);
    const filter = { _id: new Types.ObjectId(id) };
    const item = await collection.findOne(filter, { session });
    if (!item) throw new NotFoundException('Content not found');
    if (hide && item.isHidden)
      throw new ConflictException('Content is already hidden');
    if (hide)
      await collection.updateOne(
        filter,
        { $set: { isHidden: true } },
        { session },
      );
    else await collection.deleteOne(filter, { session });

    if (type === ReportTargetType.REVIEW) {
      const [rating] = await collection
        .aggregate(
          [
            { $match: { hotelId: item.hotelId, isHidden: { $ne: true } } },
            {
              $group: {
                _id: null,
                averageRating: { $avg: '$rating' },
                ratingCount: { $sum: 1 },
              },
            },
          ],
          { session },
        )
        .toArray();
      await this.connection
        .collection('hotels')
        .updateOne(
          { _id: item.hotelId },
          {
            $set: {
              averageRating: rating?.averageRating ?? null,
              ratingCount: rating?.ratingCount ?? 0,
            },
          },
          { session },
        );
    }
  }
}
