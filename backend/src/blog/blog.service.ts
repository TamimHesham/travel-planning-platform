import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { promises as fs } from 'fs';
import type { Connection } from 'mongoose';
import { Model, Types } from 'mongoose';
import { basename, join } from 'path';
import { CreatePostDto } from './dto/create-post.dto';
import { PaginationDto, PostSort, QueryPostsDto } from './dto/query-posts.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import {
  BLOG_MEDIA_URL_PREFIX,
  BLOG_UPLOAD_DIR,
  MAX_IMAGES_PER_POST,
} from './media.config';
import { Comment, CommentDocument } from './schemas/comment.schema';
import { Like, LikeDocument } from './schemas/like.schema';
import { Post, PostDocument, PostStatus } from './schemas/post.schema';
import {
  Report,
  ReportDocument,
  ReportStatus,
  ReportTargetType,
} from './schemas/report.schema';
import { Tag, TagDocument } from './schemas/tag.schema';

const AUTHOR_FIELDS = 'name firstName lastName username profilePicture avatar';

const SORTS: Record<PostSort, Record<string, 1 | -1>> = {
  [PostSort.NEWEST]: { publishedAt: -1, createdAt: -1 },
  [PostSort.OLDEST]: { publishedAt: 1, createdAt: 1 },
  [PostSort.MOST_LIKED]: { likesCount: -1, publishedAt: -1 },
  [PostSort.MOST_COMMENTED]: { commentsCount: -1, publishedAt: -1 },
};

export function paginate(query: PaginationDto) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 10;
  return { page, limit, skip: (page - 1) * limit };
}

@Injectable()
export class BlogService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Comment.name) private readonly commentModel: Model<CommentDocument>,
    @InjectModel(Like.name) private readonly likeModel: Model<LikeDocument>,
    @InjectModel(Tag.name) private readonly tagModel: Model<TagDocument>,
    @InjectModel(Report.name) private readonly reportModel: Model<ReportDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  private publicFilter() {
    return { status: PostStatus.PUBLISHED, isHidden: false };
  }

  async createPost(userId: string, dto: CreatePostDto) {
    const status = dto.status ?? PostStatus.DRAFT;
    const post = await this.postModel.create({
      author: new Types.ObjectId(userId),
      title: dto.title,
      content: dto.content,
      status,
      tags: dto.tags ?? [],
      publishedAt: status === PostStatus.PUBLISHED ? new Date() : undefined,
    });
    await this.syncTags(post.tags);
    return post;
  }

  async listPosts(query: QueryPostsDto) {
    const filter: Record<string, any> = this.publicFilter();
    if (query.q) filter.$text = { $search: query.q };
    if (query.tag) filter.tags = query.tag.trim().toLowerCase();
    if (query.author) filter.author = new Types.ObjectId(query.author);
    return this.runPostQuery(filter, query);
  }

  async listMyPosts(userId: string, query: QueryPostsDto) {
    const filter: Record<string, any> = { author: new Types.ObjectId(userId) };
    if (query.status) filter.status = query.status;
    if (query.q) filter.$text = { $search: query.q };
    if (query.tag) filter.tags = query.tag.trim().toLowerCase();
    return this.runPostQuery(filter, query);
  }

  async listPostsByTag(tag: string, query: QueryPostsDto) {
    return this.listPosts({ ...query, tag });
  }

  async listTags() {
    return this.tagModel.find({ postsCount: { $gt: 0 } }).sort({ postsCount: -1, name: 1 }).limit(100);
  }

  private async runPostQuery(filter: Record<string, any>, query: QueryPostsDto) {
    const { page, limit, skip } = paginate(query);
    const sort = SORTS[query.sort ?? PostSort.NEWEST];
    const [data, total] = await Promise.all([
      this.postModel
        .find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .populate('author', AUTHOR_FIELDS),
      this.postModel.countDocuments(filter),
    ]);
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async getPost(id: string, userId?: string) {
    const post = await this.postModel.findById(id).populate('author', AUTHOR_FIELDS);
    if (!post) throw new NotFoundException('Post not found');
    const isPublic = post.status === PostStatus.PUBLISHED && !post.isHidden;
    const authorId = this.authorIdOf(post);
    if (!isPublic && authorId !== userId) throw new NotFoundException('Post not found');
    return post;
  }

  async updatePost(id: string, userId: string, dto: UpdatePostDto) {
    const post = await this.findOwnedPost(id, userId);
    const previousTags = [...post.tags];
    const wasPublished = post.status === PostStatus.PUBLISHED;

    if (dto.title !== undefined) post.title = dto.title;
    if (dto.content !== undefined) post.content = dto.content;
    if (dto.tags !== undefined) post.tags = dto.tags;
    if (dto.status !== undefined) {
      post.status = dto.status;
      if (dto.status === PostStatus.PUBLISHED && !wasPublished) {
        post.publishedAt = new Date();
      }
    }

    await post.save();
    await this.syncTags([...previousTags, ...post.tags]);
    return post;
  }

  async deletePost(id: string, userId: string) {
    const post = await this.findOwnedPost(id, userId);
    await this.removePostCascade(post);
    return { message: 'Post deleted' };
  }

  async likePost(postId: string, userId: string) {
    const post = await this.postModel.findOne({ _id: postId, ...this.publicFilter() });
    if (!post) throw new NotFoundException('Post not found');
    try {
      await this.likeModel.create({
        post: post._id,
        user: new Types.ObjectId(userId),
      });
    } catch (error: any) {
      if (error?.code === 11000) {
        throw new ConflictException('You already liked this post');
      }
      throw error;
    }
    const updated = await this.postModel.findByIdAndUpdate(
      post._id,
      { $inc: { likesCount: 1 } },
      { new: true },
    );
    return { liked: true, likesCount: updated?.likesCount ?? post.likesCount + 1 };
  }

  async unlikePost(postId: string, userId: string) {
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');
    const result = await this.likeModel.deleteOne({
      post: post._id,
      user: new Types.ObjectId(userId),
    });
    if (result.deletedCount === 0) {
      throw new NotFoundException('You have not liked this post');
    }
    const updated = await this.postModel.findOneAndUpdate(
      { _id: post._id, likesCount: { $gt: 0 } },
      { $inc: { likesCount: -1 } },
      { new: true },
    );
    return { liked: false, likesCount: updated?.likesCount ?? 0 };
  }

  async getAuthor(authorId: string, query: PaginationDto) {
    const userModel = this.connection.model('User');
    const user: any = await userModel.findById(authorId).lean();
    if (!user || user.status === 'deleted') throw new NotFoundException('Author not found');
    const author = {
      _id: user._id,
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      username: user.username,
      profilePicture: user.profilePicture ?? user.avatar,
      bio: user.bio,
      joinedAt: user.createdAt,
    };
    const posts = await this.runPostQuery(
      { ...this.publicFilter(), author: new Types.ObjectId(authorId) },
      query as QueryPostsDto,
    );
    return { author, posts };
  }

  async addImages(
    postId: string,
    userId: string,
    files: Express.Multer.File[] | undefined,
  ) {
    const uploaded = files ?? [];
    try {
      if (uploaded.length === 0) {
        throw new BadRequestException('At least one image file is required');
      }
      const post = await this.findOwnedPost(postId, userId);
      if (post.images.length + uploaded.length > MAX_IMAGES_PER_POST) {
        throw new BadRequestException(
          `A post can have at most ${MAX_IMAGES_PER_POST} images`,
        );
      }
      for (const file of uploaded) {
        post.images.push({
          url: `${BLOG_MEDIA_URL_PREFIX}/${file.filename}`,
          filename: file.filename,
          mimeType: file.mimetype,
          size: file.size,
        });
      }
      await post.save();
      return post;
    } catch (error) {
      await Promise.all(uploaded.map((file) => this.deleteFile(file.filename)));
      throw error;
    }
  }

  async removeImage(postId: string, imageId: string, userId: string) {
    const post = await this.findOwnedPost(postId, userId);
    const image = post.images.find((item: any) => String(item._id) === imageId);
    if (!image) throw new NotFoundException('Image not found');
    await this.postModel.updateOne({ _id: post._id }, { $pull: { images: { _id: imageId } } });
    await this.deleteFile(image.filename);
    return { message: 'Image deleted' };
  }

  async adminHidePost(id: string) {
    const post = await this.postModel.findByIdAndUpdate(id, { isHidden: true }, { new: true });
    if (!post) throw new NotFoundException('Post not found');
    await this.syncTags(post.tags);
    return post;
  }

  async adminUnhidePost(id: string) {
    const post = await this.postModel.findByIdAndUpdate(id, { isHidden: false }, { new: true });
    if (!post) throw new NotFoundException('Post not found');
    await this.syncTags(post.tags);
    return post;
  }

  async adminDeletePost(id: string) {
    const post = await this.postModel.findById(id);
    if (!post) throw new NotFoundException('Post not found');
    await this.removePostCascade(post);
    return { message: 'Post deleted' };
  }

  private authorIdOf(post: PostDocument): string {
    const author: any = post.author;
    return String(author?._id ?? author);
  }

  private async findOwnedPost(id: string, userId: string) {
    const post = await this.postModel.findById(id);
    if (!post) throw new NotFoundException('Post not found');
    if (this.authorIdOf(post) !== userId) {
      throw new ForbiddenException('You can only modify your own posts');
    }
    return post;
  }

  private async removePostCascade(post: PostDocument) {
    const commentIds = (await this.commentModel.find({ post: post._id }).select('_id')).map(
      (comment) => comment._id,
    );
    await Promise.all([
      this.commentModel.deleteMany({ post: post._id }),
      this.likeModel.deleteMany({ post: post._id }),
      this.reportModel.updateMany(
        {
          status: ReportStatus.PENDING,
          $or: [
            { targetType: ReportTargetType.POST, targetId: post._id },
            { targetType: ReportTargetType.COMMENT, targetId: { $in: commentIds } },
          ],
        },
        { $set: { status: ReportStatus.DELETED, resolvedAt: new Date() } },
      ),
      ...post.images.map((image) => this.deleteFile(image.filename)),
    ]);
    await post.deleteOne();
    await this.syncTags(post.tags);
  }

  private async syncTags(names: string[]) {
    const unique = Array.from(new Set(names.map((name) => name.trim().toLowerCase()))).filter(
      (name) => name.length > 0,
    );
    for (const name of unique) {
      const postsCount = await this.postModel.countDocuments({
        tags: name,
        ...this.publicFilter(),
      });
      if (postsCount === 0) {
        await this.tagModel.deleteOne({ name });
      } else {
        await this.tagModel.updateOne({ name }, { $set: { postsCount } }, { upsert: true });
      }
    }
  }

  private async deleteFile(filename: string) {
    try {
      await fs.unlink(join(BLOG_UPLOAD_DIR, basename(filename)));
    } catch {
      return;
    }
  }
}
