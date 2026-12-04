import { handleChat } from '@/server/agent';
import { getDb } from '@/server/db';
import { ApiError, handle, parseId } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const id = parseId((await ctx.params).id);
    if (id === null) throw new ApiError(404, 'CASE_NOT_FOUND', 'Nie znaleziono zgłoszenia');
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Nieprawidłowe żądanie czatu');
    }
    return handleChat(getDb(), id, body, request.signal);
  });
}
