import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sniffImageType } from '@/server/images';

const examples = fileURLToPath(new URL('../../../../assets/example-images/', import.meta.url));
const read = (name: string) => new Uint8Array(readFileSync(join(examples, name)));

describe('sniffImageType (magic bytes only)', () => {
  it('detects JPEG content in a file named .png', () => {
    expect(sniffImageType(read('laptop-1.png'))).toBe('jpeg');
  });

  it('detects WebP content', () => {
    expect(sniffImageType(read('laptop-2.webp'))).toBe('webp');
  });

  it('detects JPEG files', () => {
    expect(sniffImageType(read('phone-1.jpg'))).toBe('jpeg');
    expect(sniffImageType(read('phone-2.jpeg'))).toBe('jpeg');
  });

  it('detects PNG by its 8-byte signature', () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
    expect(sniffImageType(png)).toBe('png');
  });

  it('returns null for text renamed to .jpg', () => {
    expect(sniffImageType(new TextEncoder().encode('to nie jest zdjęcie'))).toBeNull();
  });

  it('returns null for empty input', () => {
    expect(sniffImageType(new Uint8Array(0))).toBeNull();
  });

  it('requires the full WebP signature (RIFF....WEBP)', () => {
    const riffWave = new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WAVE');
    expect(sniffImageType(riffWave)).toBeNull();
  });
});
