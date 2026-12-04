'use client';

import { useState } from 'react';
import { DECISIONS, type Decision } from '@/domain/types';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { t } from '@/lib/messages-pl';
import { readApiError } from '@/components/case-view/types';

const MIN_REASON = 10;

/** Manual decision with a mandatory reason (PRD 4.9, AC-42). The current proposal cannot be chosen again. */
export function OverrideDialog({
  caseId,
  currentDecision,
  onClose,
  onDecided,
}: {
  caseId: number;
  currentDecision: Decision | null;
  onClose: () => void;
  onDecided: () => void;
}) {
  const [decision, setDecision] = useState<Decision | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const length = reason.trim().length;
  const valid = decision !== null && length >= MIN_REASON;

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/cases/${caseId}/decision`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'override', decision, reason: reason.trim() }),
      });
      if (!res.ok) {
        const failure = await readApiError(res);
        setError(failure.fields?.reason ?? failure.message ?? 'Nie udało się zapisać decyzji');
        return;
      }
      onDecided();
    } catch {
      setError('Nie udało się zapisać decyzji. Spróbuj ponownie.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog title="Zmień decyzję" onClose={onClose}>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold text-text-strong">Nowa decyzja</legend>
        {DECISIONS.map((d) => {
          const isCurrent = d === currentDecision;
          return (
            <div key={d} className="flex items-center gap-2">
              <label className={`flex items-center gap-3 text-md ${isCurrent ? 'text-text-muted' : 'cursor-pointer text-text-secondary'}`}>
                <input
                  type="radio"
                  name="override-decision"
                  value={d}
                  disabled={isCurrent}
                  checked={decision === d}
                  onChange={() => setDecision(d)}
                  className="size-4 accent-brand-primary"
                />
                {t.DECISION_LABELS[d]}
              </label>
              {isCurrent ? <span className="text-sm text-text-muted">(aktualna propozycja)</span> : null}
            </div>
          );
        })}
      </fieldset>
      <div className="mt-4">
        <div className="mb-1 flex items-baseline justify-between">
          <label htmlFor="override-reason" className="text-sm font-semibold text-text-strong">
            Powód (min. {MIN_REASON} znaków)
          </label>
          <span className="text-sm text-text-muted">
            {length}/{MIN_REASON}
          </span>
        </div>
        <textarea
          id="override-reason"
          rows={4}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-(--radius-input) border border-border-default p-3 text-md"
        />
        {reason !== '' && length < MIN_REASON ? <p className="mt-1 text-sm text-brand-error">{t.OVERRIDE_REASON_TOO_SHORT}</p> : null}
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-brand-error">
          {error}
        </p>
      ) : null}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Anuluj
        </Button>
        <Button loading={saving} disabled={!valid} onClick={() => void save()}>
          Zapisz decyzję
        </Button>
      </div>
    </Dialog>
  );
}
