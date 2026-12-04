import { FieldError } from './FieldError';

export interface OrderItem {
  productId: number;
  name: string;
  category: string;
  quantity: number;
}

/** Radio list for multi-product orders; the choice is required. */
export function ProductPicker({
  items,
  value,
  error,
  onChange,
}: {
  items: OrderItem[];
  value: number | undefined;
  error?: string;
  onChange: (productId: number) => void;
}) {
  return (
    <fieldset aria-describedby={error ? 'error-productId' : undefined} className="rounded-sm border border-border-default p-4">
      <legend className="px-1 text-sm font-semibold text-text-strong">
        Produkt z zamówienia <span className="text-brand-error">*</span>
      </legend>
      <div className="flex flex-col gap-2">
        {items.map((item) => (
          <label key={item.productId} className="flex cursor-pointer items-center gap-3 text-md text-text-secondary">
            <input
              type="radio"
              name="productId"
              value={item.productId}
              checked={value === item.productId}
              onChange={() => onChange(item.productId)}
              className="size-4 accent-brand-primary"
            />
            {item.name} × {item.quantity}
          </label>
        ))}
      </div>
      <FieldError id="error-productId" message={error} />
    </fieldset>
  );
}
