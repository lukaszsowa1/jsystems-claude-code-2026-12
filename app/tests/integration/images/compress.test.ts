import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ImageError, compressImage, sniffImageType } from '@/server/images';

const examples = fileURLToPath(new URL('../../../../assets/example-images/', import.meta.url));
const read = (name: string) => new Uint8Array(readFileSync(join(examples, name)));
const opts = { maxUploadBytes: 10_485_760, maxDimension: 1568, jpegQuality: 80 };

async function expectImageError(promise: Promise<unknown>, code: ImageError['code']) {
  const err = await promise.then(
    () => {
      throw new Error('expected compressImage to reject');
    },
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ImageError);
  expect((err as ImageError).code).toBe(code);
}

describe('compressImage', () => {
  it('converts laptop-1.png (JPEG content) to a JPEG no larger than 1568 px with no EXIF', async () => {
    const out = await compressImage(read('laptop-1.png'), opts);
    expect(sniffImageType(out.jpeg)).toBe('jpeg');
    expect(out.originalType).toBe('jpeg');
    expect(out.originalBytes).toBe(read('laptop-1.png').byteLength);
    expect(Math.max(out.width, out.height)).toBeLessThanOrEqual(1568);
    expect(Math.max(out.width, out.height)).toBe(1568);
    expect(out.bytes).toBe(out.jpeg.byteLength);
    expect((await sharp(out.jpeg).metadata()).exif).toBeUndefined();
  });

  it('compresses laptop-1.png within the 3 s TAC-05 budget', async () => {
    const started = performance.now();
    await compressImage(read('laptop-1.png'), opts);
    const elapsedMs = performance.now() - started;
    console.log(`TAC-05 laptop-1.png compressImage: ${elapsedMs.toFixed(0)} ms`);
    expect(elapsedMs).toBeLessThan(3000);
  });

  it('converts laptop-2.webp to JPEG', async () => {
    const out = await compressImage(read('laptop-2.webp'), opts);
    expect(out.originalType).toBe('webp');
    expect(sniffImageType(out.jpeg)).toBe('jpeg');
  });

  it('does not enlarge the small phone-2.jpeg and keeps its size', async () => {
    const input = read('phone-2.jpeg');
    const meta = await sharp(Buffer.from(input)).metadata();
    const swapped = (meta.orientation ?? 1) >= 5;
    const expectedW = swapped ? meta.height : meta.width;
    const expectedH = swapped ? meta.width : meta.height;
    const out = await compressImage(input, opts);
    console.log(`phone-2.jpeg original ${meta.width}x${meta.height}, output ${out.width}x${out.height}`);
    expect(out.width).toBe(expectedW);
    expect(out.height).toBe(expectedH);
  });

  it('compresses every example image without error', async () => {
    const names = readdirSync(examples).filter((n) => !n.toLowerCase().endsWith('.md'));
    expect(names.length).toBeGreaterThanOrEqual(5);
    for (const name of names) {
      const out = await compressImage(read(name), opts);
      expect(sniffImageType(out.jpeg)).toBe('jpeg');
    }
  });

  it('rejects input over maxUploadBytes with FILE_TOO_LARGE before decoding', async () => {
    const tooBig = new Uint8Array(10_485_761); // zeros: not an image, so only the size check can fire
    await expectImageError(compressImage(tooBig, opts), 'FILE_TOO_LARGE');
  });

  it('rejects text renamed to .jpg with UNSUPPORTED_IMAGE', async () => {
    const text = new TextEncoder().encode('To jest zwykły tekst, a nie zdjęcie.');
    await expectImageError(compressImage(text, opts), 'UNSUPPORTED_IMAGE');
  });

  it('rejects empty input with UNSUPPORTED_IMAGE', async () => {
    await expectImageError(compressImage(new Uint8Array(0), opts), 'UNSUPPORTED_IMAGE');
  });

  it('rejects random bytes after a valid JPEG header with IMAGE_DECODE_FAILED', async () => {
    const broken = new Uint8Array([0xff, 0xd8, 0xff, ...randomBytes(2048)]);
    await expectImageError(compressImage(broken, opts), 'IMAGE_DECODE_FAILED');
  });
});
