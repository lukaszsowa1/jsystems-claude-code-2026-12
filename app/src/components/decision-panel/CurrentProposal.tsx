'use client';

import { Button } from '@/components/ui/Button';
import { t } from '@/lib/messages-pl';
import type { Decision, Outcome } from '@/domain/types';

export function CurrentProposal({
  decision,
  outcome,
  fallback,
  canConfirm,
  closed,
  confirming,
  error,
  onConfirm,
  onOverride,
}: {
  decision: Decision | null;
  outcome: Outcome | null;
  /** Decision computed by the rules when there is no proposal (agent unavailable); shown as information only. */
  fallback: Decision | null;
  canConfirm: boolean;
  closed: boolean;
  confirming: boolean;
  error: string | null;
  onConfirm: () => void;
  onOverride: () => void;
}) {
  return (
    <section aria-labelledby="panel-proposal" className="rounded-sm border border-border-brand-subtle p-4">
      <h3 id="panel-proposal" className="mb-2 text-sm font-bold uppercase tracking-badge text-text-muted">
        Aktualna propozycja
      </h3>
      {decision ? (
        <>
          <p className="text-xl font-bold text-text-strong">{t.DECISION_LABELS[decision]}</p>
          {outcome ? <p className="text-md text-text-secondary">{t.OUTCOME_LABELS[outcome]}</p> : null}
        </>
      ) : (
        <p className="text-md text-text-secondary">
          Brak propozycji decyzji.{fallback ? ` Wynik reguł: ${t.DECISION_LABELS[fallback]}.` : ''}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button loading={confirming} disabled={closed || !canConfirm} onClick={onConfirm}>
          Zatwierdź
        </Button>
        <Button variant="outline" disabled={closed || confirming} onClick={onOverride}>
          Zmień decyzję
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-brand-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
