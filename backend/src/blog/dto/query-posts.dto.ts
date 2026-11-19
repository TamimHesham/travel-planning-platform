import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsMongoId, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PostStatus } from '../schemas/post.schema';

export enum PostSort {
  NEWEST = 'newest',
  OLDEST = 'oldest',
  MOST_LIKED = 'most_liked',
  MOST_COMMENTED = 'most_commented',
}

export class PaginationDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10, deprecated: true, description: 'Page size is fixed at 10' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class QueryPostsDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Search published titles, tags and author names' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ example: 'lisbon' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  tag?: string;

  @ApiPropertyOptional({ description: 'Filter by author id' })
  @IsOptional()
  @IsMongoId()
  author?: string;

  @ApiPropertyOptional({ enum: PostSort, default: PostSort.NEWEST })
  @IsOptional()
  @IsEnum(PostSort)
  sort?: PostSort;

  @ApiPropertyOptional({ enum: PostStatus, description: 'Only used by GET /posts/mine' })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;
}
