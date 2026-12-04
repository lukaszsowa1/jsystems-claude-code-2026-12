import Link from 'next/link';

export type CaseStatusFilter = 'all' | 'open' | 'closed';

const FILTERS: { value: CaseStatusFilter; label: string }[] = [
  { value: 'all', label: 'Wszystkie' },
  { value: 'open', label: 'Otwarte' },
  { value: 'closed', label: 'Zamknięte' },
];

/** Status filter pills as plain links, so the filter lives in the URL query (ADR-003 3.6). */
export function StatusFilter({ status }: { status: CaseStatusFilter }) {
  return (
    <nav aria-label="Filtr statusu" className="mb-4 flex gap-2">
      {FILTERS.map((f) => {
        const active = f.value === status;
        return (
          <Link
            key={f.value}
            href={`/cases?status=${f.value}`}
            aria-current={active ? 'page' : undefined}
            className={`rounded-(--radius-full) border px-4 py-1 text-sm font-bold transition-colors ${
              active
                ? 'border-brand-primary bg-brand-primary text-white'
                : 'border-border-brand-subtle bg-background-default text-brand-primary hover:bg-background-primary-subtle'
            }`}
          >
            {f.label}
          </Link>
        );
      })}
    </nav>
  );
}
