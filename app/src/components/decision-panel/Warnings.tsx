import type { CaseFacts, Decision, ImageAnalysis, JevJudgment, PolicyOutcome } from '@/domain/types';
import { t } from '@/lib/messages-pl';
import type { JevRunView } from '@/components/case-view/types';

const FIELD_LABELS = { category: 'Kategoria', model: 'Model', purchaseDate: 'Data zakupu' } as const;

function photoIssues(analysis: ImageAnalysis | null): string[] {
  if (!analysis) return [];
  const r = analysis.result;
  const issues: string[] = [];
  if (!r.deviceVisible) issues.push('Na zdjęciu nie widać urządzenia');
  if (r.deviceMatchesCategory === 'no') issues.push('Urządzenie na zdjęciu nie pasuje do wybranej kategorii');
  if (r.assessmentConfidence === 'low') issues.push('Niska pewność oceny zdjęcia');
  if (analysis.kind === 'complaint' && r.deviceVisible && analysis.result.showsReportedProblem !== 'yes') {
    issues.push('Zdjęcie nie pokazuje zgłoszonego problemu');
  }
  return issues;
}

/** AC-28: a hard rule wins; when Jev recommended something else the panel says so. */
export function hardRuleConflict(outcome: PolicyOutcome | null, runs: JevRunView[]): string | null {
  if (!outcome || !outcome.hard) return null;
  const latest = runs.at(-1);
  const recommended = latest?.judgments.find((j: JevJudgment) => j.key === 'recommended_decision');
  if (!recommended || typeof recommended.value !== 'string' || recommended.value === outcome.decision) return null;
  return t.HARD_RULE_CONFLICT(outcome.appliedRuleIds.join(', '), t.DECISION_LABELS[recommended.value as Decision] ?? recommended.value);
}

export function Warnings({
  facts,
  outcome,
  runs,
  analysis,
}: {
  facts: CaseFacts;
  outcome: PolicyOutcome | null;
  runs: JevRunView[];
  analysis: ImageAnalysis | null;
}) {
  const items: string[] = [];
  if (facts.orderState === 'not_found') items.push(t.ORDER_NOT_FOUND_PANEL);
  for (const w of facts.orderWarnings) {
    items.push(`${FIELD_LABELS[w.field]} w formularzu („${w.formValue}”) różni się od zamówienia („${w.orderValue}”)`);
  }
  const conflict = hardRuleConflict(outcome, runs);
  if (conflict) items.push(conflict);
  items.push(...photoIssues(analysis));

  return (
    <section aria-labelledby="panel-warnings">
      <h3 id="panel-warnings" className="mb-2 text-sm font-bold uppercase tracking-badge text-text-muted">
        Ostrzeżenia
      </h3>
      {items.length === 0 ? (
        <p className="text-sm text-text-muted">Brak ostrzeżeń.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((text) => (
            <li key={text} className="flex gap-2 rounded-xs bg-background-warning-subtle p-2 text-sm text-text-secondary">
              <span aria-hidden="true" className="font-bold text-brand-warning">
                !
              </span>
              <span>{text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
