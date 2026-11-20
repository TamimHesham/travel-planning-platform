import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, open, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const imageUploadOptions = {
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
};

export async function storeImage(
  directory: string,
  file?: Express.Multer.File,
) {
  const bytes = file?.buffer;
  if (!bytes || bytes.length > imageUploadOptions.limits.fileSize) {
    throw new BadRequestException('Upload a JPG or PNG image of at most 5 MB');
  }
  const extension = imageExtension(bytes, file.mimetype);
  const filename = `${randomUUID()}.${extension}`;
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, filename), bytes, { flag: 'wx' });
  return filename;
}

function imageExtension(bytes: Buffer, mediaType: string): 'jpg' | 'png' {
  const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (mediaType === 'image/png' && bytes.subarray(0, 8).equals(pngSignature))
    return 'png';
  if (
    mediaType === 'image/jpeg' &&
    bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
  )
    return 'jpg';
  throw new BadRequestException('Upload a valid JPG or PNG image');
}

export async function validateStoredImage(
  file: Express.Multer.File,
): Promise<void> {
  const handle = await open(file.path, 'r');
  try {
    const header = Buffer.alloc(8);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    imageExtension(header.subarray(0, bytesRead), file.mimetype);
  } finally {
    await handle.close();
  }
}
