import { notFound } from 'next/navigation';
import { CaseView } from '@/components/case-view/CaseView';
import type { CaseViewData } from '@/components/case-view/types';
import { getDb } from '@/server/db';
import { parseId } from '@/server/http/errors';
import { getCaseViewModel } from '@/server/pipeline/view-model';

export const dynamic = 'force-dynamic';

/** Case page (PRD 9.2, 9.3, ADR-003 3.1): loads the view model on the server; the client orchestrates steps, chat and panel. */
export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  const vm = id === null ? null : getCaseViewModel(getDb(), id);
  if (!vm) notFound();
  // The view model is plain data (numbers, strings, JSON); the cast only bridges the server record types and the client mirror.
  return <CaseView initial={vm as unknown as CaseViewData} />;
}
