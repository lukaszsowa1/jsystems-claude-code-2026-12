'use client';

import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FieldError } from './FieldError';
import { INPUT_CLASS, OrderLookup } from './OrderLookup';
import { PhotoUpload } from './PhotoUpload';
import { ProductPicker } from './ProductPicker';
import { TypeToggle } from './TypeToggle';
import { useCaseForm, type FormMeta } from './useCaseForm';

export type { FormMeta } from './useCaseForm';

function Field({
  id,
  label,
  error,
  marker,
  counter,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  marker?: string;
  counter?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-semibold text-text-strong">
          {label}{' '}
          {marker ? <span className="ml-2 text-xs font-bold text-brand-primary">{marker}</span> : null}
        </label>
        {counter ? <span className="text-xs text-text-muted">{counter}</span> : null}
      </div>
      {children}
      <FieldError id={`error-${id}`} message={error} />
    </div>
  );
}

const inputClass = (error?: string) => `${INPUT_CLASS} ${error ? 'border-brand-error' : 'border-border-default'}`;
const aria = (id: string, error?: string) => ({ 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `error-${id}` : undefined });

/** New case form (PRD 9.1, ADR-003 3.2). Validation uses the same Zod schema as POST /api/cases. */
export function CaseForm({ meta }: { meta: FormMeta }) {
  const f = useCaseForm(meta);
  const { values, errors } = f;
  const complaint = values.type === 'complaint';

  return (
    <Card className="mx-auto max-w-[720px]">
      <h1 className="mb-6 text-2xl font-bold text-text-strong">Nowe zgłoszenie</h1>
      {f.alert ? (
        <div role="alert" className="mb-6 rounded-sm border border-brand-error bg-background-default p-4 text-md text-brand-error">
          {f.alert}
        </div>
      ) : null}
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void f.submit();
        }}
      >
        <div>
          <span className="mb-1 block text-sm font-semibold text-text-strong">Typ zgłoszenia</span>
          <TypeToggle value={values.type} onChange={f.setType} />
        </div>

        <OrderLookup
          value={values.orderNumber}
          error={errors.orderNumber}
          state={f.lookup}
          warnings={f.warnings}
          onChange={f.setOrderNumber}
          onLookup={() => void f.lookupOrder()}
        />

        {f.order && f.order.items.length > 1 ? (
          <ProductPicker items={f.order.items} value={values.productId} error={errors.productId} onChange={f.chooseProduct} />
        ) : null}

        <Field id="reasonCategory" label="Powód zgłoszenia" error={errors.reasonCategory}>
          <select
            id="reasonCategory"
            value={values.reasonCategory}
            className={inputClass(errors.reasonCategory)}
            {...aria('reasonCategory', errors.reasonCategory)}
            onChange={(e) => f.setField('reasonCategory', e.target.value)}
            onBlur={() => f.validateField('reasonCategory')}
          >
            <option value="">Wybierz powód</option>
            {f.reasonOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>

        <Field id="category" label="Kategoria sprzętu" error={errors.category}>
          <select
            id="category"
            value={values.category}
            className={inputClass(errors.category)}
            {...aria('category', errors.category)}
            onChange={(e) => f.setField('category', e.target.value)}
            onBlur={() => f.validateField('category')}
          >
            <option value="">Wybierz kategorię</option>
            {meta.categories.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>

        <Field id="model" label="Model" error={errors.model}>
          <input
            id="model"
            type="text"
            value={values.model}
            className={inputClass(errors.model)}
            {...aria('model', errors.model)}
            onChange={(e) => f.setField('model', e.target.value)}
            onBlur={() => f.validateField('model')}
          />
        </Field>

        <Field id="purchaseDate" label="Data zakupu" error={errors.purchaseDate}>
          <input
            id="purchaseDate"
            type="date"
            max={meta.businessDate}
            value={values.purchaseDate}
            className={inputClass(errors.purchaseDate)}
            {...aria('purchaseDate', errors.purchaseDate)}
            onChange={(e) => f.setField('purchaseDate', e.target.value)}
            onBlur={() => f.validateField('purchaseDate')}
          />
        </Field>

        <Field id="description" label="Opis" marker={complaint ? 'wymagane' : undefined} counter={`${values.description.length}/2000`} error={errors.description}>
          <textarea
            id="description"
            rows={5}
            value={values.description}
            className={inputClass(errors.description)}
            {...aria('description', errors.description)}
            onChange={(e) => f.setField('description', e.target.value)}
            onBlur={() => f.validateField('description')}
          />
        </Field>

        <PhotoUpload
          file={f.photo}
          previewUrl={f.photoUrl}
          error={errors.photo}
          accept={meta.acceptedTypes.join(',')}
          onSelect={f.selectPhoto}
          onRemove={f.removePhoto}
        />

        <div className="pt-2">
          <Button type="submit" loading={f.submitting}>
            Przeanalizuj zgłoszenie
          </Button>
        </div>
      </form>
    </Card>
  );
}
