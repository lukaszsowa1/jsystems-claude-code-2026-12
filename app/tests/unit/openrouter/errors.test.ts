import { APICallError, NoObjectGeneratedError } from 'ai';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { StepError, toStepError } from '@/server/openrouter/errors';

function apiError(statusCode: number | undefined, message = 'upstream failure') {
  return new APICallError({ message, url: 'https://openrouter.ai/api/v1/chat/completions', requestBodyValues: {}, statusCode });
}

describe('toStepError (ADR-001 section 3.1)', () => {
  it.each([
    [429, 'RATE_LIMITED', 502],
    [402, 'PROVIDER_CREDITS', 502],
    [503, 'UPSTREAM_ERROR', 502],
    [500, 'UPSTREAM_ERROR', 502],
    [524, 'UPSTREAM_TIMEOUT', 504],
  ] as const)('maps HTTP %i to %s / %i', (status, code, httpStatus) => {
    const err = toStepError(apiError(status));
    expect(err).toBeInstanceOf(StepError);
    expect(err.code).toBe(code);
    expect(err.httpStatus).toBe(httpStatus);
    expect(err.detail.length).toBeGreaterThan(0);
  });

  it('maps a TimeoutError DOMException to UPSTREAM_TIMEOUT 504', () => {
    const err = toStepError(new DOMException('The operation timed out', 'TimeoutError'));
    expect(err.code).toBe('UPSTREAM_TIMEOUT');
    expect(err.httpStatus).toBe(504);
  });

  it('maps an AbortError DOMException to UPSTREAM_TIMEOUT 504', () => {
    expect(toStepError(new DOMException('aborted', 'AbortError')).code).toBe('UPSTREAM_TIMEOUT');
  });

  it('maps a Zod validation error to INVALID_MODEL_OUTPUT 422', () => {
    const parsed = z.object({ a: z.string() }).safeParse({ a: 1 });
    if (parsed.success) throw new Error('expected parse failure');
    const err = toStepError(parsed.error);
    expect(err.code).toBe('INVALID_MODEL_OUTPUT');
    expect(err.httpStatus).toBe(422);
  });

  it('maps NoObjectGeneratedError to INVALID_MODEL_OUTPUT 422', () => {
    const err = toStepError(
      new NoObjectGeneratedError({
        message: 'No object generated',
        response: { id: 'x', timestamp: new Date(), modelId: 'm' },
        usage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined } as never,
        finishReason: 'stop',
      }),
    );
    expect(err.code).toBe('INVALID_MODEL_OUTPUT');
  });

  it('maps network errors and unknown values to UPSTREAM_ERROR 502', () => {
    expect(toStepError(apiError(undefined, 'fetch failed')).code).toBe('UPSTREAM_ERROR');
    expect(toStepError(new TypeError('fetch failed')).code).toBe('UPSTREAM_ERROR');
    expect(toStepError('boom').code).toBe('UPSTREAM_ERROR');
  });

  it('returns an existing StepError unchanged', () => {
    const original = new StepError('RATE_LIMITED', 'x');
    expect(toStepError(original)).toBe(original);
  });
});
