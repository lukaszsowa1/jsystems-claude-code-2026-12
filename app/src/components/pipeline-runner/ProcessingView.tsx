'use client';

// Progress list shown while the AI steps run (PRD 4.1 steps 6-8, ADR-003 3.3). Colour is never the only signal:
// every state has an icon and a text.
import type { ReactNode } from 'react';
import type { StepName, StepStatus } from '@/domain/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { t } from '@/lib/messages-pl';
import type { StepRows } from '@/components/case-view/types';

const STATUS_TEXT: Record<StepStatus, string> = {
  pending: 'oczekuje',
  running: 'w toku',
  done: 'gotowe',
  failed: 'błąd',
  skipped: 'pominięto',
};

function StatusIcon({ status }: { status: StepStatus }): ReactNode {
  if (status === 'running') return <Spinner className="text-brand-primary" />;
  const icon = { pending: '○', done: '✓', failed: '✕', skipped: '–' }[status];
  const colour = { pending: 'text-text-muted', done: 'text-brand-success', failed: 'text-brand-error', skipped: 'text-text-muted' }[status];
  return (
    <span aria-hidden="true" className={`inline-flex size-4 items-center justify-center text-md font-bold ${colour}`}>
      {icon}
    </span>
  );
}

type RowSpec = { label: string; step?: StepName; fixed?: StepStatus };

const ROWS: RowSpec[] = [
  { label: t.STEP_NAME_ORDER, fixed: 'done' },
  { label: t.STEP_LABELS.image_analysis, step: 'image_analysis' },
  { label: t.STEP_NAME_RULES, fixed: 'done' },
  { label: t.STEP_LABELS.jev, step: 'jev' },
  { label: t.STEP_LABELS.agent, step: 'agent' },
];

/** The stored message is "Krok <nazwa> nie powiódł się: <powód>"; only the reason is shown under the title. */
function reasonOf(message: string, title: string): string {
  const rest = message.startsWith(title) ? message.slice(title.length) : message;
  return rest.replace(/^[:\s]+/, '').trim();
}

export function ProcessingView({
  rows,
  busy = false,
  onRetry,
  onSkip,
}: {
  rows: StepRows;
  busy?: boolean;
  onRetry: (step: StepName) => void;
  onSkip: (step: StepName) => void;
}) {
  return (
    <Card className="mx-auto max-w-[640px]">
      <h1 className="mb-1 text-2xl font-bold text-text-strong">Przygotowuję propozycję decyzji</h1>
      <p className="mb-5 text-sm text-text-muted">Kroki analizy wykonują się po kolei. Możesz zostawić tę stronę otwartą.</p>
      <ul aria-live="polite" className="flex flex-col gap-3">
        {ROWS.map((spec) => {
          const row = spec.step ? rows[spec.step] : { status: spec.fixed ?? 'done' };
          const failed = row.status === 'failed' && spec.step;
          const title = t.STEP_FAILED(spec.label);
          const reason = failed ? reasonOf(row.error?.message ?? '', title) : '';
          return (
            <li key={spec.label} className="flex flex-col gap-2 rounded-sm border border-border-default px-4 py-3">
              <div className="flex items-center gap-3">
                <StatusIcon status={row.status} />
                <span className="flex-1 text-md font-semibold text-text-strong">{spec.label}</span>
                <span className="text-sm text-text-muted">{STATUS_TEXT[row.status]}</span>
              </div>
              {failed ? (
                <div className="flex flex-col gap-2 pl-7">
                  <p className="text-sm text-brand-error">
                    <span className="font-bold">{title}</span>
                    {reason ? <span className="block">{reason}</span> : null}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="primary" className="px-5! py-2! text-sm!" disabled={busy} onClick={() => onRetry(spec.step!)}>
                      Ponów
                    </Button>
                    <Button variant="outline" disabled={busy} onClick={() => onSkip(spec.step!)}>
                      Kontynuuj bez tego kroku
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
