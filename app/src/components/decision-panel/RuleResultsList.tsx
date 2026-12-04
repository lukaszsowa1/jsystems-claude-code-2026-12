import type { KnownIssueResult, RuleItem, RuleResults } from '@/domain/types';
import { t } from '@/lib/messages-pl';

const STATUS: Record<RuleItem['status'], { icon: string; text: string; colour: string }> = {
  pass: { icon: '✓', text: 'spełniona', colour: 'text-brand-success' },
  fail: { icon: '✕', text: 'niespełniona', colour: 'text-brand-error' },
  not_applicable: { icon: '–', text: 'nie dotyczy', colour: 'text-text-muted' },
  not_verified: { icon: '?', text: 'niezweryfikowana', colour: 'text-brand-warning' },
};

const CLASSIFICATION: Record<KnownIssueResult['classification'], string> = {
  qualifying: 'kwalifikuje się',
  not_qualifying: 'nie kwalifikuje się',
  user_damage: 'uszkodzenie z winy użytkownika',
  informational: 'informacja',
};

function dateConditionText(issue: KnownIssueResult): string | null {
  if (!issue.dateCondition) return null;
  const kind = issue.dateCondition.kind === 'purchasedOnOrAfter' ? 'kupiono od' : 'kupiono do';
  const met = issue.dateConditionMet === true ? 'warunek spełniony' : issue.dateConditionMet === false ? 'warunek niespełniony' : 'warunek nie dotyczy';
  return `${kind} ${issue.dateCondition.date} — ${met}`;
}

/** Rule results with status icon, Polish label and value; known issues with card, classification and date condition. */
export function RuleResultsList({ results }: { results: RuleResults }) {
  return (
    <section aria-labelledby="panel-rules">
      <h3 id="panel-rules" className="mb-2 text-sm font-bold uppercase tracking-badge text-text-muted">
        Wyniki reguł
      </h3>
      <ul className="flex flex-col gap-1">
        {results.items.map((item) => {
          const s = STATUS[item.status];
          return (
            <li key={item.ruleId} className="flex items-start gap-2 text-sm">
              <span aria-hidden="true" className={`w-4 text-center font-bold ${s.colour}`}>
                {s.icon}
              </span>
              <span className="sr-only">{s.text}: </span>
              <span className="text-text-secondary">{item.labelPl}</span>
            </li>
          );
        })}
      </ul>
      {results.derived.productCard === 'absent' && !results.items.some((i) => i.labelPl === t.NO_CARD) ?<p className="mt-2 text-sm text-brand-warning">{t.NO_CARD}</p> : null}
      {results.knownIssues.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {results.knownIssues.map((issue) => (
            <li key={issue.issueId} className="rounded-xs bg-background-light p-2 text-sm">
              <p className="font-semibold text-text-strong">Karta: {issue.cardFile}</p>
              <span className="inline-block rounded-(--radius-full) bg-background-primary-subtle px-2 py-0.5 text-sm font-bold text-brand-primary">
                {CLASSIFICATION[issue.classification]}
              </span>
              {dateConditionText(issue) ? <p className="mt-1 text-text-secondary">{dateConditionText(issue)}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
