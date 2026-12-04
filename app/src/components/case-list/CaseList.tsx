'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';
import type { CaseType, Decision, Routing } from '@/domain/types';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { t } from '@/lib/messages-pl';
import { Pagination, totalPages } from './Pagination';
import { StatusFilter, type CaseStatusFilter } from './StatusFilter';

/** One row of GET /api/cases (CaseListRow). Types only: components never import server code. */
export interface CaseListItem {
  id: number;
  caseNumber: string;
  createdAt: string;
  type: CaseType;
  productName: string;
  status: 'open' | 'closed';
  proposal: { version: number; decision: Decision | null; routing: Routing } | null;
  finalDecision: { decision: Decision; source: 'ai' | 'human' } | null;
}

export const CASE_LIST_PAGE_SIZE = 50;

const ROUTING_TONES: Record<Routing, BadgeTone> = {
  ready: 'success',
  human: 'warning',
  customer_info: 'info',
};

const DATE_FORMAT = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Polish date and time in Warsaw time, e.g. 04.12.2026 14:05. */
export function formatCreatedAt(iso: string): string {
  return DATE_FORMAT.format(new Date(iso)).replace(', ', ' ');
}

const HEADERS = ['Nr', 'Utworzono', 'Typ', 'Produkt', 'Propozycja', 'Routing', 'Status', 'Decyzja ostateczna'];

export function CaseList({
  rows,
  total,
  page,
  status,
}: {
  rows: CaseListItem[];
  total: number;
  page: number;
  status: CaseStatusFilter;
}) {
  const router = useRouter();
  const pages = totalPages(total, CASE_LIST_PAGE_SIZE);

  // The whole row opens the case; a click on the case-number link is left to the link itself.
  const openRow = (event: MouseEvent<HTMLTableRowElement>, id: number) => {
    if ((event.target as HTMLElement).closest('a')) return;
    router.push(`/cases/${id}`);
  };

  return (
    <Card className="p-4">
      <h1 className="mb-4 text-2xl font-bold text-text-strong">Zgłoszenia</h1>
      <StatusFilter status={status} />
      {rows.length === 0 ? (
        <p className="py-8 text-center text-md text-text-muted">
          <Link href="/" className="font-bold text-brand-primary underline">
            {t.CASE_LIST_EMPTY}
          </Link>
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-brand-subtle text-text-muted">
                  {HEADERS.map((h) => (
                    <th key={h} scope="col" className="px-3 py-2 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={(event) => openRow(event, row.id)}
                    className="cursor-pointer border-b border-border-default hover:bg-background-primary-subtle"
                  >
                    <td className="px-3 py-3 font-bold">
                      <Link href={`/cases/${row.id}`} className="text-brand-primary underline">
                        {row.caseNumber}
                      </Link>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">{formatCreatedAt(row.createdAt)}</td>
                    <td className="px-3 py-3">{t.CASE_TYPE_LABELS[row.type]}</td>
                    <td className="px-3 py-3">{row.productName}</td>
                    <td className="px-3 py-3">{row.proposal?.decision ? t.DECISION_LABELS[row.proposal.decision] : '—'}</td>
                    <td className="px-3 py-3">
                      {row.proposal ? (
                        <Badge tone={ROUTING_TONES[row.proposal.routing]}>{t.ROUTING_LABELS[row.proposal.routing]}</Badge>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-3">{row.status === 'open' ? 'Otwarta' : 'Zamknięta'}</td>
                    <td className="px-3 py-3">
                      {row.finalDecision
                        ? `${t.DECISION_LABELS[row.finalDecision.decision]} (${t.DECISION_SOURCE_LABELS[row.finalDecision.source]})`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pages={pages} status={status} />
        </>
      )}
    </Card>
  );
}
