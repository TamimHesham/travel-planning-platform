import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PostDocument = HydratedDocument<Post>;

export enum PostStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
}

@Schema()
export class PostImage {
  @Prop({ required: true })
  url: string;

  @Prop({ required: true })
  filename: string;

  @Prop({ required: true })
  mimeType: string;

  @Prop({ required: true })
  size: number;
}

export const PostImageSchema = SchemaFactory.createForClass(PostImage);

@Schema({ timestamps: true })
export class Post {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  author: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 200 })
  title: string;

  @Prop({ required: true, maxlength: 20000 })
  content: string;

  @Prop({ type: String, enum: PostStatus, default: PostStatus.DRAFT, index: true })
  status: PostStatus;

  @Prop({ type: [{ type: String, lowercase: true, trim: true }], default: [], index: true })
  tags: string[];

  @Prop({ type: [PostImageSchema], default: [] })
  images: PostImage[];

  @Prop({ default: false, index: true })
  isHidden: boolean;

  @Prop({ default: 0, min: 0 })
  likesCount: number;

  @Prop({ default: 0, min: 0 })
  commentsCount: number;

  @Prop()
  publishedAt?: Date;
}

export const PostSchema = SchemaFactory.createForClass(Post);
PostSchema.index({ title: 'text', content: 'text' });
PostSchema.index({ author: 1, status: 1, createdAt: -1 });
PostSchema.index({ status: 1, isHidden: 1, publishedAt: -1 });
