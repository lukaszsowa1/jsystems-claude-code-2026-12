import { formatCreatedAt } from '@/components/case-list/CaseList';
import { t } from '@/lib/messages-pl';
import type { FinalDecisionView } from '@/components/case-view/types';

/** Final decision with source, timestamp and the override reason, if any (PRD AC-43). */
export function ClosedBanner({ finalDecision }: { finalDecision: FinalDecisionView }) {
  const parts = [
    `Decyzja ostateczna: ${t.DECISION_LABELS[finalDecision.decision]}`,
    `Źródło: ${t.DECISION_SOURCE_LABELS[finalDecision.source]}`,
    formatCreatedAt(finalDecision.decidedAt),
  ];
  if (finalDecision.overrideReason) parts.push(`Powód: ${finalDecision.overrideReason}`);
  return (
    <div role="status" className="rounded-sm border border-brand-success bg-background-success-subtle px-4 py-3 text-md font-semibold text-text-strong">
      <span aria-hidden="true" className="mr-2 text-brand-success">
        ✓
      </span>
      {parts.join(' · ')}
    </div>
  );
}
