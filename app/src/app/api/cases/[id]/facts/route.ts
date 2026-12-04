import { z } from 'zod';
import { getDb } from '@/server/db';
import { ApiError, handle, parseId } from '@/server/http/errors';
import { applyFactsChange } from '@/server/pipeline/facts-change';
import { loadCase } from '@/server/pipeline/steps';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FactsPatchSchema = z
  .object({
    purchaseDate: z.string().optional(),
    orderNumber: z.string().nullable().optional(),
    productId: z.number().int().positive().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'EMPTY');

export function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const db = getDb();
    const id = loadCase(db, parseId((await ctx.params).id)).id;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Dane zawierają błędy', { form: 'Wyślij poprawny JSON' });
    }
    const parsed = FactsPatchSchema.safeParse(body);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? 'form')] ??= 'Nieprawidłowa wartość';
      throw new ApiError(400, 'VALIDATION_FAILED', 'Podaj datę zakupu, numer zamówienia lub produkt', fields);
    }
    return Response.json(applyFactsChange(db, id, parsed.data));
  });
}
