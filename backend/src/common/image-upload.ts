import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const imageUploadOptions = {
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
};

export async function storeImage(
  directory: string,
  file?: Express.Multer.File,
) {
  const bytes = file?.buffer;
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const isPng =
    file?.mimetype === 'image/png' && bytes?.subarray(0, 8).equals(png);
  const isJpeg =
    file?.mimetype === 'image/jpeg' &&
    bytes?.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if (
    !bytes ||
    bytes.length > imageUploadOptions.limits.fileSize ||
    (!isPng && !isJpeg)
  ) {
    throw new BadRequestException('Upload a JPG or PNG image of at most 5 MB');
  }
  const filename = `${randomUUID()}.${isPng ? 'png' : 'jpg'}`;
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, filename), bytes, { flag: 'wx' });
  return filename;
}
