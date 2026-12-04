import { t } from '@/lib/messages-pl';
import type { ProposalView } from '@/components/case-view/types';

/** Previous proposals, newest first; collapsed by default (ADR-003 3.5 section 7). */
export function ProposalHistory({ previous }: { previous: ProposalView[] }) {
  return (
    <details className="rounded-sm border border-border-default p-3 text-sm">
      <summary className="cursor-pointer font-bold uppercase tracking-badge text-text-muted">Historia propozycji</summary>
      {previous.length === 0 ? (
        <p className="mt-2 text-text-muted">Brak wcześniejszych propozycji.</p>
      ) : (
        <ol className="mt-2 flex flex-col gap-2">
          {previous.map((p) => (
            <li key={p.id} className="text-text-secondary">
              <span className="font-semibold">v{p.version}</span> · {p.decision ? t.DECISION_LABELS[p.decision] : 'brak decyzji'}
              {p.outcome ? ` · ${t.OUTCOME_LABELS[p.outcome]}` : ''} · {t.ROUTING_LABELS[p.routing]}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
