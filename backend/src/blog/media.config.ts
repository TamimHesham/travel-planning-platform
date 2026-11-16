import { BadRequestException } from '@nestjs/common';
import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { randomUUID } from 'crypto';
import { existsSync, mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { join } from 'path';

export const BLOG_UPLOAD_DIR = join(process.cwd(), 'uploads', 'blog');
export const BLOG_MEDIA_URL_PREFIX = '/api/media/blog';
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES_PER_UPLOAD = 5;
export const MAX_IMAGES_PER_POST = 10;

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export const blogMulterOptions: MulterOptions = {
  storage: diskStorage({
    destination: (_req, _file, callback) => {
      if (!existsSync(BLOG_UPLOAD_DIR)) {
        mkdirSync(BLOG_UPLOAD_DIR, { recursive: true });
      }
      callback(null, BLOG_UPLOAD_DIR);
    },
    filename: (_req, file, callback) => {
      callback(null, `${randomUUID()}${EXTENSION_BY_MIME[file.mimetype] ?? ''}`);
    },
  }),
  fileFilter: (_req, file, callback) => {
    if (!EXTENSION_BY_MIME[file.mimetype]) {
      return callback(
        new BadRequestException('Only JPEG, PNG and WEBP images are allowed'),
        false,
      );
    }
    callback(null, true);
  },
  limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: MAX_FILES_PER_UPLOAD },
};
