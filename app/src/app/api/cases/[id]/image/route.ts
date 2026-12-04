import { getCaseImage, getDb } from '@/server/db';
import { ApiError, handle, parseId } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const id = parseId((await ctx.params).id);
    const image = id === null ? null : getCaseImage(getDb(), id);
    if (!image) throw new ApiError(404, 'CASE_NOT_FOUND', 'Nie znaleziono zgłoszenia');
    return new Response(new Uint8Array(image.jpeg), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' },
    });
  });
}
