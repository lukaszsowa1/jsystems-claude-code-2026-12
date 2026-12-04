export type ImageErrorCode = 'FILE_TOO_LARGE' | 'UNSUPPORTED_IMAGE' | 'IMAGE_DECODE_FAILED';

export class ImageError extends Error {
  readonly code: ImageErrorCode;

  constructor(code: ImageErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ImageError';
    this.code = code;
  }
}
