'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildCaseInputSchema,
  CASE_INPUT_ERROR_CODES,
  isReasonCompatible,
  type CaseType,
} from '@/domain/types';
import { caseInputErrorMessage, t } from '@/lib/messages-pl';
import type { LookupState, OrderData } from './OrderLookup';
import type { OrderItem } from './ProductPicker';

export interface Option<V extends string = string> {
  value: V;
  label: string;
}

export interface FormMeta {
  businessDate: string;
  categories: Option[];
  reasonCategories: { complaint: Option[]; return: Option[] };
  maxUploadBytes: number;
  acceptedTypes: string[];
}

export interface FormValues {
  type: CaseType;
  orderNumber: string;
  productId: number | undefined;
  reasonCategory: string;
  category: string;
  model: string;
  purchaseDate: string;
  description: string;
}

export type Errors = Record<string, string>;

const EMPTY: FormValues = {
  type: 'complaint',
  orderNumber: '',
  productId: undefined,
  reasonCategory: '',
  category: '',
  model: '',
  purchaseDate: '',
  description: '',
};

// Not in messages-pl yet (server uses the shorter "Dodaj zdjęcie").
const PHOTO_REQUIRED = 'Dodaj zdjęcie urządzenia';
const PRODUCT_REQUIRED = 'Wybierz produkt z zamówienia';
const FALLBACK_ERROR = 'Nieprawidłowa wartość';
const NETWORK_ERROR = 'Nie udało się połączyć z serwerem. Spróbuj ponownie.';
const ORDER_LOAD_ERROR = 'Nie udało się wczytać zamówienia. Spróbuj ponownie.';
const KNOWN_CODES: readonly string[] = CASE_INPUT_ERROR_CODES;
const ALLOWED_EXTENSIONS = ['jpeg', 'jpg', 'png', 'webp'];
const FIELDS = ['type', 'orderNumber', 'productId', 'reasonCategory', 'category', 'model', 'purchaseDate', 'description', 'photo'];

/** Client photo check (size, then MIME or extension). The server's magic-byte check stays authoritative. */
export function validatePhoto(file: File, meta: Pick<FormMeta, 'maxUploadBytes' | 'acceptedTypes'>): string | null {
  if (file.size > meta.maxUploadBytes) return t.FILE_TOO_LARGE;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!meta.acceptedTypes.includes(file.type) && !ALLOWED_EXTENSIONS.includes(ext)) return t.UNSUPPORTED_IMAGE;
  return null;
}

/** Drops stale "required" errors on fields that a prefill has just filled. */
function clearFilledErrors(errors: Errors, before: FormValues): Errors {
  const copy = { ...errors };
  for (const field of ['category', 'model', 'purchaseDate'] as const) if (!before[field]) delete copy[field];
  return copy;
}

function selectedProduct(order: OrderData | null, productId: number | undefined): OrderItem | undefined {
  if (!order) return undefined;
  if (order.items.length === 1) return order.items[0];
  return order.items.find((i) => i.productId === productId);
}

/** Fills only EMPTY category / model / purchase date from the order and product. */
function prefill(values: FormValues, order: OrderData, product: OrderItem | undefined): FormValues {
  return {
    ...values,
    purchaseDate: values.purchaseDate || order.orderDate,
    category: values.category || product?.category || '',
    model: values.model || product?.name || '',
  };
}

export function useCaseForm(meta: FormMeta) {
  const router = useRouter();
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const photoUrlRef = useRef<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [lookup, setLookup] = useState<LookupState>({ status: 'idle' });
  const [submitting, setSubmitting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastLookedUp = useRef<string | null>(null);
  const submittingRef = useRef(false);

  const schema = useMemo(() => buildCaseInputSchema(meta.businessDate), [meta.businessDate]);
  const order = lookup.status === 'found' ? lookup.order : null;

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    },
    [],
  );

  /** Swaps the selected photo and its preview object URL, revoking the previous one. */
  const replacePhoto = useCallback((file: File | null) => {
    if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    photoUrlRef.current = file ? URL.createObjectURL(file) : null;
    setPhoto(file);
    setPhotoUrl(photoUrlRef.current);
  }, []);

  const validate = useCallback(
    (v: FormValues, file: File | null, currentOrder: OrderData | null): Errors => {
      const out: Errors = {};
      const parsed = schema.safeParse({
        type: v.type,
        reasonCategory: v.reasonCategory,
        orderNumber: v.orderNumber,
        productId: v.productId,
        category: v.category,
        model: v.model,
        purchaseDate: v.purchaseDate,
        description: v.description,
      });
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const field = String(issue.path[0] ?? 'form');
          if (out[field]) continue;
          out[field] = KNOWN_CODES.includes(issue.message)
            ? caseInputErrorMessage(issue.message as (typeof CASE_INPUT_ERROR_CODES)[number], meta.businessDate)
            : FALLBACK_ERROR;
        }
      }
      // Zod skips the object-level refinement while other fields are invalid; show this error alongside them.
      if (v.type === 'complaint' && !out.description && v.description.trim().length < 10) {
        out.description = caseInputErrorMessage('DESCRIPTION_REQUIRED', meta.businessDate);
      }
      if (currentOrder && currentOrder.items.length > 1 && v.productId === undefined) out.productId = PRODUCT_REQUIRED;
      if (!file) out.photo = PHOTO_REQUIRED;
      return out;
    },
    [schema, meta.businessDate],
  );

  /** Re-validates one field (blur) and drops/sets only its error. */
  const validateField = useCallback(
    (field: string, v: FormValues = values) => {
      const next = validate(v, photo, order)[field];
      setErrors((prev) => {
        const copy = { ...prev };
        if (next) copy[field] = next;
        else delete copy[field];
        return copy;
      });
    },
    [validate, values, photo, order],
  );

  const setField = useCallback(
    <K extends keyof FormValues>(field: K, value: FormValues[K]) => {
      const next = { ...values, [field]: value };
      setValues(next);
      if (errors[field]) validateField(field, next);
    },
    [values, errors, validateField],
  );

  const setType = useCallback(
    (type: CaseType) => {
      const reasonCategory = isReasonCompatible(type, values.reasonCategory) ? values.reasonCategory : '';
      const next = { ...values, type, reasonCategory };
      setValues(next);
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy.reasonCategory;
        if (copy.description) {
          const d = validate(next, photo, order).description;
          if (d) copy.description = d;
          else delete copy.description;
        }
        return copy;
      });
    },
    [values, validate, photo, order],
  );

  const setOrderNumber = useCallback(
    (raw: string) => {
      if (!/^\d*$/.test(raw)) {
        // Non-digit input is ignored; show the schema's message.
        setErrors((prev) => ({ ...prev, orderNumber: caseInputErrorMessage('ORDER_NUMBER_INVALID', meta.businessDate) }));
        return;
      }
      abortRef.current?.abort();
      lastLookedUp.current = null;
      setLookup({ status: 'idle' });
      setValues((prev) => ({ ...prev, orderNumber: raw, productId: undefined }));
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy.orderNumber;
        delete copy.productId;
        return copy;
      });
    },
    [meta.businessDate],
  );

  const lookupOrder = useCallback(async () => {
    const number = values.orderNumber.trim();
    if (number === lastLookedUp.current) return;
    abortRef.current?.abort();
    if (!/^\d{1,9}$/.test(number)) {
      lastLookedUp.current = null;
      setLookup({ status: 'idle' });
      return;
    }
    lastLookedUp.current = number;
    const controller = new AbortController();
    abortRef.current = controller;
    setLookup({ status: 'loading' });
    try {
      const res = await fetch(`/api/orders/${number}`, { signal: controller.signal });
      const body = (await res.json()) as OrderData | { error?: { message?: string } };
      if (controller.signal.aborted) return;
      if (res.status === 404) {
        setLookup({ status: 'error', message: t.ORDER_NOT_FOUND(number) });
        return;
      }
      if (!res.ok) {
        setLookup({ status: 'error', message: (body as { error?: { message?: string } }).error?.message ?? ORDER_LOAD_ERROR });
        return;
      }
      const found = body as OrderData;
      setLookup({ status: 'found', order: found });
      const only = found.items.length === 1 ? found.items[0] : undefined;
      setValues((prev) => ({ ...prefill(prev, found, only), productId: only?.productId }));
      setErrors((prev) => clearFilledErrors(prev, values));
    } catch (e) {
      if (controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return;
      lastLookedUp.current = null;
      setLookup({ status: 'error', message: ORDER_LOAD_ERROR });
    }
  }, [values]);

  const chooseProduct = useCallback(
    (productId: number) => {
      const product = order?.items.find((i) => i.productId === productId);
      setValues((prev) => (order ? { ...prefill(prev, order, product), productId } : { ...prev, productId }));
      setErrors((prev) => {
        const copy = clearFilledErrors(prev, values);
        delete copy.productId;
        return copy;
      });
    },
    [order, values],
  );

  const selectPhoto = useCallback(
    (file: File) => {
      const problem = validatePhoto(file, meta);
      if (problem) {
        replacePhoto(null);
        setErrors((prev) => ({ ...prev, photo: problem }));
        return;
      }
      replacePhoto(file);
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy.photo;
        return copy;
      });
    },
    [meta, replacePhoto],
  );

  const removePhoto = useCallback(() => replacePhoto(null), [replacePhoto]);

  // Mismatch warnings (AC-09): filled values that differ from the order data, which wins.
  const warnings = useMemo(() => {
    if (!order) return [];
    const product = selectedProduct(order, values.productId);
    const out: string[] = [];
    const label = (category: string) => meta.categories.find((c) => c.value === category)?.label ?? category;
    const add = (field: string, form: string, fromOrder: string) =>
      out.push(`${field}: formularz „${form}”, zamówienie „${fromOrder}” — zostaną użyte dane z zamówienia`);
    if (values.purchaseDate && values.purchaseDate !== order.orderDate) add('Data zakupu', values.purchaseDate, order.orderDate);
    if (product) {
      if (values.category && values.category !== product.category) add('Kategoria', label(values.category), label(product.category));
      if (values.model.trim() && values.model.trim().toLowerCase() !== product.name.toLowerCase()) add('Model', values.model.trim(), product.name);
    }
    return out;
  }, [order, values.productId, values.purchaseDate, values.category, values.model, meta.categories]);

  const submit = useCallback(async () => {
    if (submittingRef.current) return;
    setAlert(null);
    const found = validate(values, photo, order);
    setErrors(found);
    if (Object.keys(found).length > 0 || !photo) return;

    submittingRef.current = true;
    setSubmitting(true);
    const body = new FormData();
    body.set('type', values.type);
    body.set('reasonCategory', values.reasonCategory);
    if (values.orderNumber.trim()) body.set('orderNumber', values.orderNumber.trim());
    if (values.productId !== undefined) body.set('productId', String(values.productId));
    body.set('category', values.category);
    body.set('model', values.model.trim());
    body.set('purchaseDate', values.purchaseDate);
    body.set('description', values.description);
    body.set('photo', photo);
    try {
      const res = await fetch('/api/cases', { method: 'POST', body });
      const json = (await res.json()) as { caseId?: number; error?: { code?: string; message?: string; fields?: Record<string, string> } };
      if (res.ok && json.caseId !== undefined) {
        router.push(`/cases/${json.caseId}`); // stay "submitting" while navigating: no double submit
        return;
      }
      const error = json.error;
      const fieldErrors: Errors = {};
      let message: string | null = null;
      for (const [field, text] of Object.entries(error?.fields ?? {})) {
        if (FIELDS.includes(field)) fieldErrors[field] = text;
        else message = message ? `${message} ${text}` : text;
      }
      if (error?.code === 'FILE_TOO_LARGE' || error?.code === 'UNSUPPORTED_IMAGE') fieldErrors.photo = error.message ?? FALLBACK_ERROR;
      else if (Object.keys(fieldErrors).length === 0 && !message) message = error?.message ?? NETWORK_ERROR;
      setErrors(fieldErrors);
      setAlert(message);
    } catch {
      setAlert(NETWORK_ERROR);
    }
    submittingRef.current = false;
    setSubmitting(false);
  }, [validate, values, photo, order, router]);

  const reasonOptions = meta.reasonCategories[values.type];

  return {
    values,
    photo,
    photoUrl,
    errors,
    alert,
    lookup,
    order,
    warnings,
    submitting,
    reasonOptions,
    setField,
    setType,
    setOrderNumber,
    lookupOrder,
    chooseProduct,
    selectPhoto,
    removePhoto,
    validateField,
    submit,
  };
}
