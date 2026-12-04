import Link from 'next/link';
import type { CaseStatusFilter } from './StatusFilter';

export function totalPages(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/** Previous / next links keeping the status filter, and a "Strona X z Y" indicator (PRD 9.4). */
export function Pagination({ page, pages, status }: { page: number; pages: number; status: CaseStatusFilter }) {
  const href = (p: number) => `/cases?status=${status}&page=${p}`;
  const linkClass = 'rounded-(--radius-full) px-4 py-1 text-sm font-bold text-brand-primary hover:bg-background-primary-subtle';
  return (
    <nav aria-label="Stronicowanie" className="mt-4 flex items-center justify-between text-sm text-text-muted">
      {page > 1 ? <Link href={href(page - 1)} className={linkClass}>Poprzednia</Link> : <span />}
      <span>{`Strona ${page} z ${pages}`}</span>
      {page < pages ? <Link href={href(page + 1)} className={linkClass}>Następna</Link> : <span />}
    </nav>
  );
}
