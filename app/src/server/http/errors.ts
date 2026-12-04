// Shared API error shape (ADR-000 section 6): HTTP status + { error: { code, message, fields? } }, Polish messages.
import { DbError, MISSING_SAMPLE_DATA_MESSAGE } from '@/server/db/connection';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function errorResponse(status: number, code: string, message: string, fields?: Record<string, string>): Response {
  return Response.json({ error: fields ? { code, message, fields } : { code, message } }, { status });
}

/** Runs a route handler body and converts thrown errors to the shared error response. */
export async function handle(fn: () => Response | Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError) return errorResponse(e.status, e.code, e.message, e.fields);
    if (e instanceof DbError && e.code === 'NO_SAMPLE_DATA') return errorResponse(503, 'NO_SAMPLE_DATA', MISSING_SAMPLE_DATA_MESSAGE);
    console.error('[api] unexpected error', e instanceof Error ? e.message : 'unknown');
    return errorResponse(500, 'INTERNAL_ERROR', 'Wystąpił nieoczekiwany błąd. Spróbuj ponownie.');
  }
}

/** Parses a positive integer of at most 9 digits; null otherwise. */
export function parseId(value: string): number | null {
  return /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;
}
