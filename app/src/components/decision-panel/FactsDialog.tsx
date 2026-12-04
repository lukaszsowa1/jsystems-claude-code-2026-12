'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { readApiError } from '@/components/case-view/types';

interface OrderItem {
  productId: number;
  name: string;
}

/** Items of the order with this number; an unknown or malformed number gives an empty list. */
async function fetchItems(value: string): Promise<OrderItem[]> {
  const number = value.trim();
  if (!/^[1-9]\d{0,8}$/.test(number)) return [];
  try {
    const res = await fetch(`/api/orders/${number}`);
    if (!res.ok) return [];
    const body = (await res.json()) as { items?: OrderItem[] };
    return Array.isArray(body.items) ? body.items : [];
  } catch {
    return [];
  }
}

const INPUT = 'w-full rounded-(--radius-input) border border-border-default bg-background-default px-3 py-2 text-md';

/** Corrects the facts used by the rules: purchase date, order number, product (PRD 4.10, AC-38). Sends only what changed. */
export function FactsDialog({
  caseId,
  purchaseDate,
  orderNumber,
  productId,
  onClose,
  onSaved,
}: {
  caseId: number;
  purchaseDate: string;
  orderNumber: string | null;
  productId: number | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(purchaseDate);
  const [order, setOrder] = useState(orderNumber ?? '');
  const [product, setProduct] = useState<number | null>(productId);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (orderNumber) {
      void fetchItems(orderNumber).then((found) => {
        if (!cancelled) setItems(found);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [orderNumber]);

  const patch: Record<string, unknown> = {};
  if (date !== purchaseDate) patch.purchaseDate = date;
  if (order.trim() !== (orderNumber ?? '')) patch.orderNumber = order.trim() === '' ? null : order.trim();
  if (product !== null && product !== productId) patch.productId = product;
  const changed = Object.keys(patch).length > 0;

  const save = async () => {
    if (!changed || saving) return;
    setSaving(true);
    setError(null);
    setFieldErrors({});
    try {
      const res = await fetch(`/api/cases/${caseId}/facts`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const failure = await readApiError(res);
        setFieldErrors(failure.fields ?? {});
        setError(failure.fields ? null : failure.message || 'Nie udało się zapisać danych');
        return;
      }
      onSaved();
    } catch {
      setError('Nie udało się zapisać danych. Spróbuj ponownie.');
    } finally {
      setSaving(false);
    }
  };

  const field = (name: string) => (fieldErrors[name] ? <p className="mt-1 text-sm text-brand-error">{fieldErrors[name]}</p> : null);

  return (
    <Dialog title="Popraw dane sprawy" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="facts-date" className="mb-1 block text-sm font-semibold text-text-strong">
            Data zakupu
          </label>
          <input id="facts-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
          {field('purchaseDate')}
        </div>
        <div>
          <label htmlFor="facts-order" className="mb-1 block text-sm font-semibold text-text-strong">
            Numer zamówienia
          </label>
          <input
            id="facts-order"
            inputMode="numeric"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
            onBlur={() => void fetchItems(order).then(setItems)}
            className={INPUT}
          />
          {field('orderNumber')}
        </div>
        {items.length > 1 ? (
          <div>
            <label htmlFor="facts-product" className="mb-1 block text-sm font-semibold text-text-strong">
              Produkt z zamówienia
            </label>
            <select id="facts-product" value={product ?? ''} onChange={(e) => setProduct(Number(e.target.value))} className={INPUT}>
              {product === null ? <option value="">Wybierz produkt</option> : null}
              {items.map((i) => (
                <option key={i.productId} value={i.productId}>
                  {i.name}
                </option>
              ))}
            </select>
            {field('productId')}
          </div>
        ) : null}
        {field('form')}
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
        <Button loading={saving} disabled={!changed} onClick={() => void save()}>
          Zapisz dane
        </Button>
      </div>
    </Dialog>
  );
}
