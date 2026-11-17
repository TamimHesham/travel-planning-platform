
import { diskStorage } from 'multer';
import { mkdir } from 'node:fs';
import { BadRequestException } from '@nestjs/common';
import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';

export const airlineUploadOptions: MulterOptions = {
  storage: diskStorage({
    destination: (_req, _file, callback) => {
      const directory = './uploads/airlines';
      mkdir(directory, { recursive: true }, (error) => callback(error, directory));
    },

    filename: (req, file, callback) => {
      const uniqueName =
        `${Date.now()}-${Math.round(Math.random() * 1e9)}`;

      const extension = file.mimetype === 'image/png' ? '.png' : '.jpg';
      callback(null, `${uniqueName}${extension}`);
    },
  }),

  limits: {
    fileSize: 5 * 1024 * 1024,
  },

  fileFilter: (req, file, callback) => {
    const allowedTypes = ['image/jpeg', 'image/png'];

    if (!allowedTypes.includes(file.mimetype)) {
      return callback(
        new BadRequestException('Only JPG and PNG images are allowed'),
        false,
      );
    }

    callback(null, true);
  },
};
