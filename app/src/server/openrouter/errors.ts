// Upstream error mapping (ADR-001 section 3.1).
import { APICallError, NoObjectGeneratedError } from 'ai';
import { ZodError } from 'zod';

export type StepErrorCode =
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_ERROR'
  | 'RATE_LIMITED'
  | 'PROVIDER_CREDITS'
  | 'INVALID_MODEL_OUTPUT';

const HTTP_STATUS: Record<StepErrorCode, 504 | 502 | 422> = {
  UPSTREAM_TIMEOUT: 504,
  UPSTREAM_ERROR: 502,
  RATE_LIMITED: 502,
  PROVIDER_CREDITS: 502,
  INVALID_MODEL_OUTPUT: 422,
};

export class StepError extends Error {
  readonly code: StepErrorCode;
  readonly httpStatus: 504 | 502 | 422;
  readonly detail: string;

  constructor(code: StepErrorCode, detail: string, options?: { cause?: unknown }) {
    super(`${code}: ${detail}`, options);
    this.name = 'StepError';
    this.code = code;
    this.httpStatus = HTTP_STATUS[code];
    this.detail = detail;
  }
}

function describe(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return text.trim() === '' ? 'brak szczegółów' : text.slice(0, 500);
}

function isAbort(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err.name === 'TimeoutError' || err.name === 'AbortError')
  );
}

export function toStepError(err: unknown): StepError {
  if (err instanceof StepError) return err;
  const detail = describe(err);
  const options = { cause: err };
  if (isAbort(err)) return new StepError('UPSTREAM_TIMEOUT', detail, options);
  if (err instanceof NoObjectGeneratedError || err instanceof ZodError) {
    return new StepError('INVALID_MODEL_OUTPUT', detail, options);
  }
  if (APICallError.isInstance(err)) {
    const status = err.statusCode;
    if (status === 524) return new StepError('UPSTREAM_TIMEOUT', detail, options);
    if (status === 429) return new StepError('RATE_LIMITED', detail, options);
    if (status === 402) return new StepError('PROVIDER_CREDITS', detail, options);
  }
  return new StepError('UPSTREAM_ERROR', detail, options);
}
