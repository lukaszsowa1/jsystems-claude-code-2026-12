import sharp, { type OutputInfo } from 'sharp';
import { ImageError } from './errors';
import { sniffImageType, type DetectedImageType } from './sniff';

export type CompressOptions = { maxUploadBytes: number; maxDimension: number; jpegQuality: number };

export type CompressedImage = {
  jpeg: Buffer;
  width: number;
  height: number;
  bytes: number;
  originalType: DetectedImageType;
  originalBytes: number;
};

/**
 * Size check, magic-byte sniff, then sharp: auto-orient, fit inside the box without
 * enlargement, re-encode as JPEG. sharp strips metadata (EXIF, GPS, ICC) by default.
 */
export async function compressImage(input: Uint8Array, opts: CompressOptions): Promise<CompressedImage> {
  if (input.byteLength > opts.maxUploadBytes) {
    throw new ImageError('FILE_TOO_LARGE', `Plik jest większy niż ${opts.maxUploadBytes} bajtów.`);
  }
  const originalType = sniffImageType(input);
  if (originalType === null) {
    throw new ImageError('UNSUPPORTED_IMAGE', 'Plik nie jest obsługiwanym zdjęciem (JPEG, PNG lub WebP).');
  }

  const buffer = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  let result: { data: Buffer; info: OutputInfo };
  try {
    result = await sharp(buffer)
      .rotate()
      .resize({ width: opts.maxDimension, height: opts.maxDimension, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: opts.jpegQuality })
      .toBuffer({ resolveWithObject: true });
  } catch (cause) {
    throw new ImageError('IMAGE_DECODE_FAILED', 'Nie udało się odczytać zdjęcia.', { cause });
  }

  return {
    jpeg: result.data,
    width: result.info.width,
    height: result.info.height,
    bytes: result.info.size,
    originalType,
    originalBytes: input.byteLength,
  };
}
