import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import type { Request } from 'express';
import {
  hotelPhotoUploadOptions,
  MAX_HOTEL_PHOTOS,
  MAX_HOTEL_PHOTO_SIZE_BYTES,
} from './hotel-photo-upload.config';

describe('hotel photo upload limits', () => {
  it('limits each request to five JPG/PNG photos of at most 5 MB', () => {
    expect(MAX_HOTEL_PHOTOS).toBe(5);
    expect(MAX_HOTEL_PHOTO_SIZE_BYTES).toBe(5 * 1024 * 1024);
    expect(hotelPhotoUploadOptions.limits).toEqual({
      fileSize: 5 * 1024 * 1024,
      files: 5,
    });
  });

  it.each(['image/jpeg', 'image/png'])('accepts %s', (mimetype) => {
    const callback = jest.fn();
    hotelPhotoUploadOptions.fileFilter?.(
      {} as Request,
      { mimetype } as Express.Multer.File,
      callback,
    );

    expect(callback).toHaveBeenCalledWith(null, true);
  });

  it('rejects other image formats', () => {
    const callback = jest.fn();
    hotelPhotoUploadOptions.fileFilter?.(
      {} as Request,
      { mimetype: 'image/webp' } as Express.Multer.File,
      callback,
    );

    expect(callback).toHaveBeenCalledWith(
      expect.any(BadRequestException),
      false,
    );
  });
});
