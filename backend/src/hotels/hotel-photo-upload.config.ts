import { BadRequestException } from '@nestjs/common';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { diskStorage } from 'multer';
import { extname, join } from 'node:path';

export const HOTEL_PHOTO_UPLOAD_DIR = join(process.cwd(), 'uploads', 'hotels');
export const MAX_HOTEL_PHOTOS = 5;
export const MAX_HOTEL_PHOTO_SIZE_BYTES = 5 * 1024 * 1024;

const extensionByMime = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
]);

export const hotelPhotoUploadOptions: MulterOptions = {
  storage: diskStorage({
    destination: (_request, _file, callback) => {
      if (!existsSync(HOTEL_PHOTO_UPLOAD_DIR)) {
        mkdirSync(HOTEL_PHOTO_UPLOAD_DIR, { recursive: true });
      }
      callback(null, HOTEL_PHOTO_UPLOAD_DIR);
    },
    filename: (_request, file, callback) => {
      callback(null, `${randomUUID()}${extensionByMime.get(file.mimetype) ?? extname(file.originalname)}`);
    },
  }),
  fileFilter: (_request, file, callback) => {
    if (!extensionByMime.has(file.mimetype)) {
      return callback(
        new BadRequestException('Only JPG and PNG images are allowed'),
        false,
      );
    }
    callback(null, true);
  },
  limits: {
    fileSize: MAX_HOTEL_PHOTO_SIZE_BYTES,
    files: MAX_HOTEL_PHOTOS,
  },
};
