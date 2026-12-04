import type { Routing } from '@/domain/types';
import { Badge } from '@/components/ui/Badge';
import { t } from '@/lib/messages-pl';
import { ROUTING_TONES } from '@/components/case-chat/ProposalCard';

/** Routing result with its reasons (PRD AC-33, ADR-003 3.5 section 1). */
export function RoutingBadge({ routing, reasons }: { routing: Routing; reasons: { code: string; text: string }[] }) {
  return (
    <section aria-label="Routing">
      <Badge tone={ROUTING_TONES[routing]}>{t.ROUTING_LABELS[routing]}</Badge>
      {reasons.length > 0 ? (
        <ul className="mt-2 list-disc pl-5 text-sm text-text-secondary">
          {reasons.map((r) => (
            <li key={r.code}>{r.text}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
