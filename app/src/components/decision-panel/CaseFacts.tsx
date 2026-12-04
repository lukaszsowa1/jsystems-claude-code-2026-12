import { Button } from '@/components/ui/Button';
import { t } from '@/lib/messages-pl';
import type { CaseViewData } from '@/components/case-view/types';

/** Form data and the effective facts used by the rules, with the correction entry point (PRD 4.10). */
export function CaseFacts({ data, closed, onEdit }: { data: CaseViewData; closed: boolean; onEdit: () => void }) {
  const { facts, form } = data.case;
  const rows: [string, string][] = [
    ['Zgłoszenie', `${t.CASE_TYPE_LABELS[data.case.type]} · ${t.REASON_LABELS[data.case.reasonCategory as keyof typeof t.REASON_LABELS] ?? data.case.reasonCategory}`],
    ['Klient', facts.customerName ?? '—'],
    ['Zamówienie', facts.orderId ? `${facts.orderId}${facts.orderStatus ? ` (${t.ORDER_STATUS_LABELS[facts.orderStatus as keyof typeof t.ORDER_STATUS_LABELS] ?? facts.orderStatus})` : ''}` : t.ORDER_UNVERIFIED],
    ['Produkt', facts.productName ?? form.model],
    ['Data zakupu', facts.effectivePurchaseDate],
    ['Z formularza', `${form.model} · ${form.category} · ${form.purchaseDate}`],
    ['Historia klienta', `${facts.history.count}`],
    ['Opis', form.description || '—'],
  ];
  return (
    <section aria-labelledby="panel-facts">
      <h3 id="panel-facts" className="mb-2 text-sm font-bold uppercase tracking-badge text-text-muted">
        Dane sprawy
      </h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {rows.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-text-muted">{name}</dt>
            <dd className="text-text-secondary">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3">
        <Button variant="outline" disabled={closed} onClick={onEdit}>
          Popraw dane
        </Button>
      </div>
    </section>
  );
}
