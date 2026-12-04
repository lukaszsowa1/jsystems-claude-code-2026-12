import { StepNameSchema } from '@/domain/types';
import { getDb } from '@/server/db';
import { ApiError, handle, parseId } from '@/server/http/errors';
import { runImageAnalysis } from '@/server/pipeline/run-image-analysis';
import { runJev } from '@/server/pipeline/run-jev';
import { loadCase } from '@/server/pipeline/steps';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function POST(_request: Request, ctx: { params: Promise<{ id: string; step: string }> }): Promise<Response> {
  return handle(async () => {
    const params = await ctx.params;
    const step = StepNameSchema.safeParse(params.step);
    if (!step.success) throw new ApiError(404, 'STEP_NOT_FOUND', 'Nieznany krok');
    const db = getDb();
    const record = loadCase(db, parseId(params.id));
    switch (step.data) {
      case 'image_analysis':
        return Response.json(await runImageAnalysis(db, record.id));
      case 'jev':
        return Response.json(await runJev(db, record.id));
      default:
        throw new ApiError(400, 'STEP_NOT_RUNNABLE', 'Ten krok nie jest uruchamiany przez ten endpoint');
    }
  });
}
