import { CaseList } from '@/components/case-list/CaseList';
import type { CaseStatusFilter } from '@/components/case-list/StatusFilter';
import { getDb, listCases } from '@/server/db';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ status?: string | string[]; page?: string | string[] }>;

const STATUSES: readonly CaseStatusFilter[] = ['all', 'open', 'closed'];

// Unknown or malformed query values fall back to the defaults (all cases, page 1) instead of failing the page.
function parseStatus(value: string | string[] | undefined): CaseStatusFilter {
  return typeof value === 'string' && (STATUSES as readonly string[]).includes(value) ? (value as CaseStatusFilter) : 'all';
}

function parsePage(value: string | string[] | undefined): number {
  return typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : 1;
}

/** Case list (PRD 4.11, AC-49, PRD 9.4). Reads the query with the Next 16 Promise-based searchParams. */
export default async function CasesPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const status = parseStatus(params.status);
  const page = parsePage(params.page);
  const { rows, total } = listCases(getDb(), { status: status === 'all' ? undefined : status, page });
  return <CaseList rows={rows} total={total} page={page} status={status} />;
}
