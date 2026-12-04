import { t } from '@/lib/messages-pl';
import { Spinner } from '@/components/ui/Spinner';
import { FieldError } from './FieldError';
import type { OrderItem } from './ProductPicker';

export interface OrderData {
  orderId: number;
  orderDate: string;
  status: string;
  customer: { id: number; name: string };
  items: OrderItem[];
}

export type LookupState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'found'; order: OrderData }
  | { status: 'error'; message: string };

export const INPUT_CLASS =
  'w-full rounded-sm border bg-background-default px-[18px] py-[14px] text-md text-text-primary placeholder:text-text-muted ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary';

function statusLabel(status: string): string {
  return (t.ORDER_STATUS_LABELS as Record<string, string>)[status] ?? status;
}

/** Order number input with the inline summary area (hint / spinner / card / not found) and mismatch warnings. */
export function OrderLookup({
  value,
  error,
  state,
  warnings,
  onChange,
  onLookup,
}: {
  value: string;
  error?: string;
  state: LookupState;
  warnings: string[];
  onChange: (value: string) => void;
  onLookup: () => void;
}) {
  return (
    <div>
      <label htmlFor="orderNumber" className="mb-1 block text-sm font-semibold text-text-strong">
        Numer zamówienia
      </label>
      <input
        id="orderNumber"
        name="orderNumber"
        inputMode="numeric"
        autoComplete="off"
        maxLength={9}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'error-orderNumber order-lookup' : 'order-lookup'}
        className={`${INPUT_CLASS} ${error ? 'border-brand-error' : 'border-border-default'}`}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onLookup}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onLookup();
          }
        }}
      />
      <FieldError id="error-orderNumber" message={error} />
      <div id="order-lookup" aria-live="polite" className="mt-2 text-sm">
        {state.status === 'idle' ? <p className="text-text-muted">{t.ORDER_HINT}</p> : null}
        {state.status === 'loading' ? (
          <p className="flex items-center gap-2 text-text-secondary">
            <Spinner /> Wczytywanie zamówienia…
          </p>
        ) : null}
        {state.status === 'error' ? <p className="text-brand-error">{state.message}</p> : null}
        {state.status === 'found' ? (
          <div className="rounded-sm border border-border-brand-subtle bg-background-primary-subtle p-4 text-text-secondary">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="font-semibold">Data zamówienia</dt>
              <dd>{state.order.orderDate}</dd>
              <dt className="font-semibold">Status</dt>
              <dd>{statusLabel(state.order.status)}</dd>
              <dt className="font-semibold">Klient</dt>
              <dd>{state.order.customer.name}</dd>
              <dt className="font-semibold">Produkty</dt>
              <dd>
                <ul>
                  {state.order.items.map((item) => (
                    <li key={item.productId}>
                      {item.name} × {item.quantity}
                    </li>
                  ))}
                </ul>
              </dd>
            </dl>
          </div>
        ) : null}
        {warnings.length > 0 ? (
          <ul className="mt-2 flex flex-col gap-1 text-brand-warning">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
