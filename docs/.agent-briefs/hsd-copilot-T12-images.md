# Brief T12 — Image intake (sniffing + compression)

Plan row T12. Worker rules: edit only the listed files, no state-changing git, return a hand-off report. **Concurrent workers:** T06 (`src/domain/known-issues`) and T11 (`src/server/config`, `src/lib/messages-pl.ts`). Do not touch their files or `package.json`. Do not depend on `server/config` (T11 is not done yet): take limits as function parameters.

## Read first
`app/AGENTS.md`; ADR-001 §3.2, §5 (`compressImage`), TAC-001-04; ADR-000 §10 key scenarios "Image validation", "Compression", TAC-05; research `docs/.agent-briefs/research/hsd-copilot-T02c-node.md` §2 (sharp facts). Example photos: `assets/example-images/` (README there: never rename, edit or describe the photos' content in tests).

## Editable files
`app/src/server/images/index.ts` (+ split files), `app/tests/unit/images/*.test.ts`, `app/tests/integration/images/*.test.ts`.

## Contract
```ts
export type DetectedImageType = 'jpeg' | 'png' | 'webp';
export class ImageError extends Error { code: 'FILE_TOO_LARGE' | 'UNSUPPORTED_IMAGE' | 'IMAGE_DECODE_FAILED' }
export function sniffImageType(bytes: Uint8Array): DetectedImageType | null;   // magic bytes only
export type CompressOptions = { maxUploadBytes: number; maxDimension: number; jpegQuality: number };
export type CompressedImage = { jpeg: Buffer; width: number; height: number; bytes: number; originalType: DetectedImageType; originalBytes: number };
export async function compressImage(input: Uint8Array, opts: CompressOptions): Promise<CompressedImage>;
```
Order: size check first (`> maxUploadBytes` → FILE_TOO_LARGE, before decoding); sniff (JPEG `FF D8 FF`; PNG `89 50 4E 47 0D 0A 1A 0A`; WebP `RIFF????WEBP`; anything else incl. 0 bytes → UNSUPPORTED_IMAGE); sharp `.rotate()` (auto-orient) → `.resize({ width: maxDimension, height: maxDimension, fit: 'inside', withoutEnlargement: true })` → `.jpeg({ quality })` → `toBuffer({ resolveWithObject: true })`; decode failure → IMAGE_DECODE_FAILED. Metadata is stripped by sharp's default — do not call `withMetadata`.

## Tests (TDD: Red first)
Unit (`sniffImageType` on byte arrays + on the real files): `laptop-1.png` → jpeg (it is JPEG content), `laptop-2.webp` → webp, `phone-1.jpg` → jpeg, a text buffer → null, empty → null.
Integration (real sharp, defaults 10485760 / 1568 / 80):
- `laptop-1.png` → JPEG output (`sniffImageType(out.jpeg) === 'jpeg'`), `max(width,height) <= 1568`, and **no EXIF**: `(await sharp(out.jpeg).metadata()).exif` is undefined.
- `phone-2.jpeg` keeps its size (387×516 — read the original size with sharp in the test rather than hard-coding if they differ; report actual values).
- every one of the 5 example images compresses without error.
- 10 MB + 1 byte buffer → FILE_TOO_LARGE; text renamed `.jpg` (just a text Buffer) → UNSUPPORTED_IMAGE; random bytes after a valid JPEG header → IMAGE_DECODE_FAILED.
- `laptop-1.png` compression completes in < 3 s (TAC-05 budget, measure and report).
Resolve the assets path from the test file location (`path.resolve(__dirname, '../../../../assets/example-images')` or similar — verify).

## Verify and hand off
`npm test -- tests/unit/images tests/integration/images`, `npm run lint`, `npm run typecheck` (Red then Green). Report files, commands with exit codes, measured sizes/timings, deviations. Do not commit.
