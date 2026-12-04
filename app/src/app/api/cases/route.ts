import { CASES_PAGE_SIZE, getDb, listCases } from '@/server/db';
import { ApiError, handle } from '@/server/http/errors';
import { createCaseFromForm } from '@/server/pipeline/create-case';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATUSES = ['all', 'open', 'closed'] as const;

export function GET(request: Request): Promise<Response> {
  return handle(() => {
    const params = new URL(request.url).searchParams;
    const status = params.get('status') ?? 'all';
    const rawPage = params.get('page') ?? '1';
    if (!(STATUSES as readonly string[]).includes(status)) {
      throw new ApiError(400, 'INVALID_QUERY', 'Nieprawidłowy filtr statusu (dozwolone: all, open, closed)');
    }
    if (!/^[1-9]\d{0,8}$/.test(rawPage)) throw new ApiError(400, 'INVALID_QUERY', 'Numer strony musi być dodatnią liczbą całkowitą');
    const page = Number(rawPage);
    const { rows, total } = listCases(getDb(), { status: status === 'all' ? undefined : (status as 'open' | 'closed'), page });
    return Response.json({ rows, total, page, pageSize: CASES_PAGE_SIZE });
  });
}

export function POST(request: Request): Promise<Response> {
  return handle(async () => {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Formularz zawiera błędy', { form: 'Wyślij dane jako multipart/form-data' });
    }
    return Response.json(await createCaseFromForm(getDb(), form), { status: 201 });
  });
}
