import { getDb } from '@/server/db';
import { ApiError, handle, parseId } from '@/server/http/errors';
import { getCaseViewModel } from '@/server/pipeline/view-model';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const id = parseId((await ctx.params).id);
    const vm = id === null ? null : getCaseViewModel(getDb(), id);
    if (!vm) throw new ApiError(404, 'CASE_NOT_FOUND', 'Nie znaleziono zgłoszenia');
    return Response.json(vm);
  });
}
