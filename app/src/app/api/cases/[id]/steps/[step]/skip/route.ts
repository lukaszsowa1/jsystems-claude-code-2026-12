import { StepNameSchema } from '@/domain/types';
import { getDb, setStep, withTransaction } from '@/server/db';
import { ApiError, handle, parseId } from '@/server/http/errors';
import { refreshPolicy } from '@/server/pipeline/policy-refresh';
import { checkSkip, loadCase } from '@/server/pipeline/steps';
import { getCaseViewModel } from '@/server/pipeline/view-model';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function POST(_request: Request, ctx: { params: Promise<{ id: string; step: string }> }): Promise<Response> {
  return handle(async () => {
    const params = await ctx.params;
    const step = StepNameSchema.safeParse(params.step);
    if (!step.success) throw new ApiError(404, 'STEP_NOT_FOUND', 'Nieznany krok');
    const db = getDb();
    const id = loadCase(db, parseId(params.id)).id;
    const policyOutcome = withTransaction(db, () => {
      checkSkip(db, id, step.data);
      setStep(db, id, step.data, { status: 'skipped' });
      return refreshPolicy(db, id);
    });
    return Response.json({ steps: getCaseViewModel(db, id)!.steps, policyOutcome });
  });
}
