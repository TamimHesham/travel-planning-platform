import type { ContentViewer } from './auth-bridge';
import { UserRole } from '../users/schemas/user.schema';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { paginate } from './blog.service';
import { CreateCommentDto, UpdateCommentDto } from './dto/comment.dto';
import { PaginationDto } from './dto/query-posts.dto';
import { Comment, CommentDocument } from './schemas/comment.schema';
import { Post, PostDocument, PostStatus } from './schemas/post.schema';

const AUTHOR_FIELDS = 'name firstName lastName username profilePicture avatar status';

@Injectable()
export class CommentsService {
  constructor(
    @InjectModel(Comment.name) private readonly commentModel: Model<CommentDocument>,
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
  ) {}

  async create(postId: string, userId: string, dto: CreateCommentDto) {
    const post = await this.postModel.findOne({
      _id: postId,
      status: PostStatus.PUBLISHED,
      isHidden: false,
    });
    if (!post) throw new NotFoundException('Post not found');
    const comment = await this.commentModel.create({
      post: post._id,
      author: new Types.ObjectId(userId),
      content: dto.content,
    });
    await this.postModel.updateOne({ _id: post._id }, { $inc: { commentsCount: 1 } });
    return comment;
  }

  async listForPost(postId: string, query: PaginationDto, viewer?: ContentViewer) {
    const post = await this.postModel.findOne({
      _id: postId,
      status: PostStatus.PUBLISHED,
    });
    const admin = viewer?.role === UserRole.ADMIN;
    if (!post || (post.isHidden && !admin && String(post.author) !== viewer?.userId))
      throw new NotFoundException('Post not found');
    const { page, limit, skip } = paginate(query);
    const filter = {
      post: post._id,
      ...(admin ? {} : viewer
        ? { $or: [{ isHidden: false }, { author: viewer.userId }] }
        : { isHidden: false }),
    };
    const [data, total] = await Promise.all([
      this.commentModel
        .find(filter)
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .populate('author', AUTHOR_FIELDS),
      this.commentModel.countDocuments(filter),
    ]);
    const visibleData = data.map((comment) => {
      const value = comment.toObject() as any;
      if (!value.author || value.author.status === 'deleted') {
        value.author = { name: 'Deleted user', firstName: 'Deleted user', lastName: '' };
      } else {
        delete value.author.status;
      }
      return value;
    });
    return { data: visibleData, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async update(commentId: string, userId: string, dto: UpdateCommentDto) {
    const comment = await this.findOwned(commentId, userId);
    comment.content = dto.content;
    await comment.save();
    return comment;
  }

  async remove(commentId: string, userId: string) {
    const comment = await this.findOwned(commentId, userId);
    await this.deleteAndCount(comment);
    return { message: 'Comment deleted' };
  }

  async adminHide(commentId: string, session: ClientSession) {
    const comment = await this.commentModel.findOneAndUpdate(
      { _id: commentId, isHidden: { $ne: true } },
      { isHidden: true },
      { new: true, session },
    );
    if (!comment) throw new ConflictException('Comment no longer available to hide');
    await this.decrementCount(comment, session);
  }

  async adminDelete(commentId: string, session: ClientSession) {
    const comment = await this.commentModel.findById(commentId).session(session);
    if (!comment) throw new NotFoundException('Comment not found');
    await this.deleteAndCount(comment, session);
  }

  private async findOwned(commentId: string, userId: string) {
    const comment = await this.commentModel.findById(commentId);
    if (!comment) throw new NotFoundException('Comment not found');
    if (String(comment.author) !== userId) {
      throw new ForbiddenException('You can only modify your own comments');
    }
    return comment;
  }

  private async deleteAndCount(comment: CommentDocument, session?: ClientSession) {
    await comment.deleteOne({ session });
    if (!comment.isHidden) await this.decrementCount(comment, session);
  }

  private async decrementCount(comment: CommentDocument, session?: ClientSession) {
    await this.postModel.updateOne(
      { _id: comment.post, commentsCount: { $gt: 0 } },
      { $inc: { commentsCount: -1 } },
      { session },
    );
  }
}
