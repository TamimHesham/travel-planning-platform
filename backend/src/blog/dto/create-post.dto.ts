import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PostStatus } from '../schemas/post.schema';

const normalizeTags = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? Array.from(
        new Set(
          value
            .filter((tag) => typeof tag === 'string')
            .map((tag: string) => tag.trim().toLowerCase())
            .filter((tag: string) => tag.length > 0),
        ),
      )
    : value;

export class CreatePostDto {
  @ApiProperty({ example: 'Three days in Lisbon', maxLength: 200 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ example: 'We landed early and walked through Alfama...' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  content: string;

  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.DRAFT })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;

  @ApiPropertyOptional({ type: [String], example: ['lisbon', 'food'] })
  @IsOptional()
  @Transform(normalizeTags)
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  tags?: string[];
}
