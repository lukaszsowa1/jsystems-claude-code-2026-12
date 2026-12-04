// Compact proposal inside a message (data-proposal part, ADR-003 3.4). A revision carries the label "Zmieniona propozycja".
import type { Decision, Outcome, Routing } from '@/domain/types';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { t } from '@/lib/messages-pl';

export interface ProposalCardData {
  decision: Decision | null;
  outcome: Outcome | null;
  routing: Routing;
  isRevision: boolean;
}

export const ROUTING_TONES: Record<Routing, BadgeTone> = { ready: 'success', human: 'warning', customer_info: 'info' };

export function ProposalCard({ proposal }: { proposal: ProposalCardData }) {
  return (
    <div className="my-2 rounded-sm border border-border-brand-subtle bg-background-default p-3">
      {proposal.isRevision ? <p className="mb-1 text-sm font-bold text-brand-primary">{t.REVISED_PROPOSAL}</p> : null}
      <p className="text-md font-bold text-text-strong">{proposal.decision ? t.DECISION_LABELS[proposal.decision] : 'Brak propozycji decyzji'}</p>
      {proposal.outcome ? <p className="text-sm text-text-secondary">{t.OUTCOME_LABELS[proposal.outcome]}</p> : null}
      <div className="mt-2">
        <Badge tone={ROUTING_TONES[proposal.routing]}>{t.ROUTING_LABELS[proposal.routing]}</Badge>
      </div>
    </div>
  );
}
