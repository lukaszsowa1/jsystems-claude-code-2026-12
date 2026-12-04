'use client';

// Right-hand decision panel (PRD 9.3, ADR-003 3.5). Sections in the agreed order; it only renders the case view model
// and calls the mutating endpoints, then asks the orchestrator to refetch.
import { useState } from 'react';
import type { CaseViewData } from '@/components/case-view/types';
import { readApiError } from '@/components/case-view/types';
import { CaseFacts } from './CaseFacts';
import { CurrentProposal } from './CurrentProposal';
import { FactsDialog } from './FactsDialog';
import { ImageSection } from './ImageSection';
import { JevJudgments } from './JevJudgments';
import { OverrideDialog } from './OverrideDialog';
import { ProposalHistory } from './ProposalHistory';
import { RoutingBadge } from './RoutingBadge';
import { RuleResultsList } from './RuleResultsList';
import { Warnings } from './Warnings';

export function DecisionPanel({
  data,
  agentUnavailable,
  onRefresh,
}: {
  data: CaseViewData;
  agentUnavailable: boolean;
  onRefresh: () => Promise<void> | void;
}) {
  const [dialog, setDialog] = useState<'override' | 'facts' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const closed = data.case.status === 'closed';
  const proposal = data.proposals.at(-1) ?? null;
  const outcome = data.policyOutcome?.outcome ?? null;
  const routing = proposal?.routing ?? outcome?.routing ?? null;
  const reasons = proposal?.routingReasons ?? outcome?.routingReasons ?? [];

  const confirm = async () => {
    setConfirming(true);
    setError(null);
    try {
      const res = await fetch(`/api/cases/${data.case.id}/decision`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'confirm' }),
      });
      if (!res.ok) setError((await readApiError(res)).message || 'Nie udało się zatwierdzić decyzji');
      await onRefresh();
    } catch {
      setError('Nie udało się zatwierdzić decyzji. Spróbuj ponownie.');
    } finally {
      setConfirming(false);
    }
  };

  const done = async () => {
    setDialog(null);
    await onRefresh();
  };

  return (
    <aside aria-label="Panel decyzji" className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto pr-1">
      {routing ? <RoutingBadge routing={routing} reasons={reasons} /> : null}
      <CurrentProposal
        decision={proposal?.decision ?? null}
        outcome={proposal?.outcome ?? null}
        fallback={outcome?.decision ?? null}
        canConfirm={Boolean(proposal?.decision) && !agentUnavailable}
        closed={closed}
        confirming={confirming}
        error={error}
        onConfirm={() => void confirm()}
        onOverride={() => setDialog('override')}
      />
      <RuleResultsList results={data.ruleResults.latest.results} />
      <JevJudgments caseId={data.case.id} runs={data.jevRuns} closed={closed} onRefresh={onRefresh} />
      <ImageSection caseId={data.case.id} analysis={data.imageAnalysis} />
      <Warnings facts={data.ruleResults.latest.facts} outcome={outcome} runs={data.jevRuns} analysis={data.imageAnalysis} />
      <ProposalHistory previous={data.proposals.slice(0, -1).reverse()} />
      <CaseFacts data={data} closed={closed} onEdit={() => setDialog('facts')} />

      {dialog === 'override' ? (
        <OverrideDialog caseId={data.case.id} currentDecision={proposal?.decision ?? null} onClose={() => setDialog(null)} onDecided={() => void done()} />
      ) : null}
      {dialog === 'facts' ? (
        <FactsDialog
          caseId={data.case.id}
          purchaseDate={data.case.form.purchaseDate}
          orderNumber={data.case.form.orderNumber}
          productId={data.case.facts.productId}
          onClose={() => setDialog(null)}
          onSaved={() => void done()}
        />
      ) : null}
    </aside>
  );
}
