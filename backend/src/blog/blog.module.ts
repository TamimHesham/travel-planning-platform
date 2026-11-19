import { ModeratedContentStore } from './moderated-content.store';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { BlogController } from './blog.controller';
import { OptionalJwtAuthGuard } from './auth-bridge';
import { BlogService } from './blog.service';
import { CommentsService } from './comments.service';
import { ReportsService } from './reports.service';
import { Comment, CommentSchema } from './schemas/comment.schema';
import { Like, LikeSchema } from './schemas/like.schema';
import { Post, PostSchema } from './schemas/post.schema';
import { Report, ReportSchema } from './schemas/report.schema';
import { Tag, TagSchema } from './schemas/tag.schema';

@Module({
  imports: [
    AuthModule,
    UsersModule,
    MongooseModule.forFeature([
      { name: Post.name, schema: PostSchema },
      { name: Comment.name, schema: CommentSchema },
      { name: Like.name, schema: LikeSchema },
      { name: Tag.name, schema: TagSchema },
      { name: Report.name, schema: ReportSchema },
    ]),
  ],
  controllers: [BlogController],
  providers: [BlogService, CommentsService, ReportsService, ModeratedContentStore, OptionalJwtAuthGuard],
  exports: [BlogService, CommentsService, ReportsService, ModeratedContentStore, MongooseModule],
})
export class BlogModule {}
