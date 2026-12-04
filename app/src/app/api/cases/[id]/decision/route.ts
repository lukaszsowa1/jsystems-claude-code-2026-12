import { getDb } from '@/server/db';
import { ApiError, handle, parseId } from '@/server/http/errors';
import { submitDecision } from '@/server/pipeline/decision';
import { loadCase } from '@/server/pipeline/steps';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const db = getDb();
    const id = loadCase(db, parseId((await ctx.params).id)).id;
    let body: unknown;
    let invalid = false;
    try {
      body = await request.json();
    } catch {
      invalid = true;
    }
    const finalDecision = submitDecision(db, id, () => {
      if (invalid) throw new ApiError(400, 'VALIDATION_FAILED', 'Nieprawidłowe dane decyzji');
      return body;
    });
    return Response.json({ finalDecision });
  });
}
