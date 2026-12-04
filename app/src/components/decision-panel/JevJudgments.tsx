'use client';

import { useState } from 'react';
import type { Decision, JevJudgment } from '@/domain/types';
import { Button } from '@/components/ui/Button';
import { t } from '@/lib/messages-pl';
import { readApiError, type JevRunView } from '@/components/case-view/types';

export const JEV_LABELS: Record<JevJudgment['key'], string> = {
  known_issue_match: 'Dopasowanie znanego problemu',
  user_caused_damage: 'Uszkodzenie z winy użytkownika',
  recommended_decision: 'Rekomendowana decyzja',
  next_step: 'Następny krok',
};

const NEXT_STEP_LABELS: Record<string, string> = {
  decide_automatically: 'Decyzja automatyczna',
  send_to_human: 'Do człowieka',
  ask_customer: 'Zapytać klienta',
};

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function judgmentValue(j: JevJudgment): string {
  if (!j.asked || j.value === null) return '—';
  if (typeof j.value === 'boolean') return j.value ? 'tak' : 'nie';
  if (j.key === 'recommended_decision') return t.DECISION_LABELS[j.value as Decision] ?? j.value;
  if (j.key === 'next_step') return NEXT_STEP_LABELS[j.value] ?? j.value;
  return j.value;
}

function Row({ j }: { j: JevJudgment }) {
  return (
    <li className="rounded-xs bg-background-light p-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-text-strong">{JEV_LABELS[j.key]}</span>
        <span className="text-text-secondary">{judgmentValue(j)}</span>
      </div>
      {j.asked && j.probability !== null ? (
        <div className="mt-1 flex items-center gap-2">
          <div className="relative h-2 flex-1 rounded-full bg-background-muted" aria-hidden="true">
            <div className="h-2 rounded-full bg-brand-primary" style={{ width: pct(j.probability) }} />
            <div className="absolute -top-1 h-4 w-0.5 bg-text-strong" style={{ left: pct(j.threshold) }} />
          </div>
          <span className="w-10 text-right font-bold text-text-strong">{pct(j.probability)}</span>
        </div>
      ) : null}
      <div className="mt-1 flex flex-wrap items-center gap-2 text-text-muted">
        <span>próg {pct(j.threshold)}</span>
        {j.confidence !== null ? <span>pewność Jev: {pct(j.confidence)}</span> : null}
        {j.belowThreshold ? (
          <span className="rounded-(--radius-full) bg-background-warning-subtle px-2 py-0.5 text-sm font-bold text-brand-warning">{t.LOW_CONFIDENCE}</span>
        ) : null}
      </div>
    </li>
  );
}

export function JevJudgments({
  caseId,
  runs,
  closed,
  onRefresh,
}: {
  caseId: number;
  runs: JevRunView[];
  closed: boolean;
  onRefresh: () => Promise<void> | void;
}) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = runs.at(-1);
  const earlier = runs.slice(0, -1).reverse();

  const rerun = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/cases/${caseId}/steps/jev`, { method: 'POST' });
      if (!res.ok) setError((await readApiError(res)).message || t.STEP_FAILED(t.STEP_LABELS.jev));
      await onRefresh();
    } catch {
      setError(t.STEP_FAILED(t.STEP_LABELS.jev));
    } finally {
      setRunning(false);
    }
  };

  return (
    <section aria-labelledby="panel-jev">
      <h3 id="panel-jev" className="mb-2 text-sm font-bold uppercase tracking-badge text-text-muted">
        Ocena Jev
      </h3>
      {latest ? (
        <ul className="flex flex-col gap-2">
          {latest.judgments.map((j) => (
            <Row key={j.key} j={j} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">Brak oceny Jev.</p>
      )}
      <div className="mt-3">
        <Button variant="outline" loading={running} disabled={closed} onClick={() => void rerun()}>
          Ponów ocenę Jev
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-brand-error">
          {error}
        </p>
      ) : null}
      {earlier.length > 0 ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-brand-primary">Wcześniejsze oceny ({earlier.length})</summary>
          {earlier.map((run) => (
            <div key={run.id} className="mt-2">
              <p className="font-semibold text-text-secondary">Ocena v{run.version}</p>
              <ul className="mt-1 flex flex-col gap-1">
                {run.judgments.map((j) => (
                  <li key={j.key} className="text-text-secondary">
                    {JEV_LABELS[j.key]}: {judgmentValue(j)}
                    {j.asked && j.probability !== null ? ` (${pct(j.probability)})` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      ) : null}
    </section>
  );
}
