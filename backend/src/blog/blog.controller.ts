import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { existsSync } from 'fs';
import { basename, join } from 'path';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUserId, OptionalJwtAuthGuard } from './auth-bridge';
import { BlogService } from './blog.service';
import { CommentsService } from './comments.service';
import { CreateCommentDto, UpdateCommentDto } from './dto/comment.dto';
import { CreatePostDto } from './dto/create-post.dto';
import { PaginationDto, QueryPostsDto } from './dto/query-posts.dto';
import { CreateReportDto } from './dto/report.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import {
  BLOG_UPLOAD_DIR,
  MAX_FILES_PER_UPLOAD,
  blogMulterOptions,
} from './media.config';
import { ParseObjectIdPipe } from './parse-object-id.pipe';
import { ReportsService } from './reports.service';

@ApiTags('Blog')
@Controller()
export class BlogController {
  constructor(
    private readonly blogService: BlogService,
    private readonly commentsService: CommentsService,
    private readonly reportsService: ReportsService,
  ) {}

  @Post('posts')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Create a blog post as draft or published (BLG-01)' })
  createPost(@CurrentUserId() userId: string, @Body() dto: CreatePostDto) {
    return this.blogService.createPost(userId, dto);
  }

  @Get('posts')
  @ApiOperation({ summary: 'Search and list published posts (BLG-02, BLG-09)' })
  listPosts(@Query() query: QueryPostsDto) {
    return this.blogService.listPosts(query);
  }

  @Get('posts/mine')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'List my own posts including drafts (BLG-03)' })
  listMyPosts(@CurrentUserId() userId: string, @Query() query: QueryPostsDto) {
    return this.blogService.listMyPosts(userId, query);
  }

  @Get('posts/:id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'Get one post; drafts are visible only to the author (BLG-02)' })
  getPost(@Param('id', ParseObjectIdPipe) id: string, @CurrentUserId() userId?: string) {
    return this.blogService.getPost(id, userId);
  }

  @Patch('posts/:id')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Edit or publish my post (BLG-04, BLG-08)' })
  updatePost(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentUserId() userId: string,
    @Body() dto: UpdatePostDto,
  ) {
    return this.blogService.updatePost(id, userId, dto);
  }

  @Delete('posts/:id')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Delete my post with its comments, likes and images (BLG-04)' })
  deletePost(@Param('id', ParseObjectIdPipe) id: string, @CurrentUserId() userId: string) {
    return this.blogService.deletePost(id, userId);
  }

  @Get('posts/:id/comments')
  @ApiOperation({ summary: 'List comments of a published post (BLG-05)' })
  listComments(@Param('id', ParseObjectIdPipe) id: string, @Query() query: PaginationDto) {
    return this.commentsService.listForPost(id, query);
  }

  @Post('posts/:id/comments')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Comment on a published post (BLG-05)' })
  createComment(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentUserId() userId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.commentsService.create(id, userId, dto);
  }

  @Patch('comments/:id')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Edit my comment (BLG-07)' })
  updateComment(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentUserId() userId: string,
    @Body() dto: UpdateCommentDto,
  ) {
    return this.commentsService.update(id, userId, dto);
  }

  @Delete('comments/:id')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Delete my comment (BLG-07)' })
  deleteComment(@Param('id', ParseObjectIdPipe) id: string, @CurrentUserId() userId: string) {
    return this.commentsService.remove(id, userId);
  }

  @Post('posts/:id/like')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Like a post, at most once per user (BLG-06)' })
  likePost(@Param('id', ParseObjectIdPipe) id: string, @CurrentUserId() userId: string) {
    return this.blogService.likePost(id, userId);
  }

  @Delete('posts/:id/like')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Remove my like from a post (BLG-06)' })
  unlikePost(@Param('id', ParseObjectIdPipe) id: string, @CurrentUserId() userId: string) {
    return this.blogService.unlikePost(id, userId);
  }

  @Post('posts/:id/images')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { files: { type: 'array', items: { type: 'string', format: 'binary' } } },
    },
  })
  @UseInterceptors(FilesInterceptor('files', MAX_FILES_PER_UPLOAD, blogMulterOptions))
  @ApiOperation({ summary: 'Upload up to 5 images (JPEG, PNG, WEBP, max 5 MB each) (BLG-10, GEN-08)' })
  addImages(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentUserId() userId: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return this.blogService.addImages(id, userId, files);
  }

  @Delete('posts/:id/images/:imageId')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Delete an image of my post (BLG-10)' })
  removeImage(
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('imageId', ParseObjectIdPipe) imageId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.blogService.removeImage(id, imageId, userId);
  }

  @Get('media/blog/:filename')
  @ApiOperation({ summary: 'Serve an uploaded blog image' })
  serveImage(@Param('filename') filename: string, @Res() response: Response) {
    const safeName = basename(filename);
    const path = join(BLOG_UPLOAD_DIR, safeName);
    if (!existsSync(path)) throw new NotFoundException('Image not found');
    return response.sendFile(path);
  }

  @Get('tags')
  @ApiOperation({ summary: 'List tags that have published posts (BLG-08)' })
  listTags() {
    return this.blogService.listTags();
  }

  @Get('tags/:tag/posts')
  @ApiOperation({ summary: 'List published posts for a tag (BLG-08)' })
  listPostsByTag(@Param('tag') tag: string, @Query() query: QueryPostsDto) {
    return this.blogService.listPostsByTag(tag, query);
  }

  @Get('authors/:id')
  @ApiOperation({ summary: 'Public author page with published posts (BLG-12)' })
  getAuthor(@Param('id', ParseObjectIdPipe) id: string, @Query() query: PaginationDto) {
    return this.blogService.getAuthor(id, query);
  }

  @Post('reports')
  @UseGuards(JwtAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Report a post or comment for admin review (GEN-09)' })
  createReport(@CurrentUserId() userId: string, @Body() dto: CreateReportDto) {
    return this.reportsService.create(userId, dto);
  }
}
