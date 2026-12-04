import { CASE_TYPES, type CaseType } from '@/domain/types';
import { t } from '@/lib/messages-pl';

/** Two-option segmented control (Reklamacja / Zwrot). */
export function TypeToggle({ value, onChange }: { value: CaseType; onChange: (type: CaseType) => void }) {
  return (
    <div role="radiogroup" aria-label="Typ zgłoszenia" className="inline-flex rounded-(--radius-full) border border-border-brand-subtle p-1">
      {CASE_TYPES.map((type) => {
        const active = value === type;
        return (
          <button
            key={type}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(type)}
            className={`rounded-(--radius-full) px-6 py-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ${
              active ? 'bg-brand-primary text-white' : 'bg-transparent text-brand-primary hover:bg-background-primary-subtle'
            }`}
          >
            {t.CASE_TYPE_LABELS[type]}
          </button>
        );
      })}
    </div>
  );
}
