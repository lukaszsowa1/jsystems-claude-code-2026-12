import { describe, expect, it } from 'vitest';
import {
  buildCaseInputSchema,
  CASE_INPUT_ERROR_CODES,
  isReasonCompatible,
  reasonsForType,
} from '@/domain/types';

const schema = buildCaseInputSchema('2026-07-01');
const base = {
  type: 'complaint',
  reasonCategory: 'battery issue',
  category: 'laptop',
  model: 'Nexon X15',
  purchaseDate: '2026-06-01',
  description: 'Bateria rozladowuje sie w godzine.',
};

function omit(key: keyof typeof base): Record<string, string> {
  const copy: Record<string, string> = { ...base };
  delete copy[key];
  return copy;
}

function codes(input: unknown): string[] {
  const r = schema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
}

describe('buildCaseInputSchema', () => {
  it('accepts a valid complaint', () => {
    expect(schema.safeParse(base).success).toBe(true);
  });
  it('requires a 10 char description for complaints', () => {
    const input = { ...base, description: ' '.repeat(9) + 'x' };
    const r = schema.safeParse(input);
    expect(r.success).toBe(false);
    expect(codes(input)).toContain('DESCRIPTION_REQUIRED');
    expect(r.error?.issues[0].path).toEqual(['description']);
  });
  it('allows a return without description', () => {
    const ret = { ...base, type: 'return', reasonCategory: 'changed mind' };
    expect(schema.safeParse({ ...ret, description: '' }).success).toBe(true);
    expect(schema.safeParse({ ...ret, description: undefined }).success).toBe(true);
  });
  it('checks the purchase date against the business date', () => {
    expect(codes({ ...base, purchaseDate: '2026-07-02' })).toContain('PURCHASE_DATE_IN_FUTURE');
    expect(schema.safeParse({ ...base, purchaseDate: '2026-07-01' }).success).toBe(true);
    expect(codes({ ...base, purchaseDate: '' })).toContain('PURCHASE_DATE_REQUIRED');
    expect(codes({ ...base, purchaseDate: '2026-02-30' })).toContain('PURCHASE_DATE_REQUIRED');
    const noDate = omit('purchaseDate');
    expect(codes(noDate)).toContain('PURCHASE_DATE_REQUIRED');
  });
  it('rejects incompatible reasons', () => {
    expect(codes({ ...base, type: 'return' })).toContain('REASON_INCOMPATIBLE');
    expect(codes({ ...base, reasonCategory: 'nonsense' })).toContain('REASON_INCOMPATIBLE');
  });
  it('reports missing required fields', () => {
    const noType = omit('type');
    expect(codes(noType)).toContain('TYPE_REQUIRED');
    const noReason = omit('reasonCategory');
    expect(codes(noReason)).toContain('REASON_REQUIRED');
    const noCategory = omit('category');
    expect(codes(noCategory)).toContain('CATEGORY_REQUIRED');
    expect(codes({ ...base, model: '   ' })).toContain('MODEL_REQUIRED');
    expect(codes({ ...base, model: 'x'.repeat(201) })).toContain('MODEL_REQUIRED');
  });
  it('normalises the order number', () => {
    const empty = schema.safeParse({ ...base, orderNumber: '' });
    expect(empty.success && empty.data.orderNumber).toBeUndefined();
    const blank = schema.safeParse({ ...base, orderNumber: '   ' });
    expect(blank.success && blank.data.orderNumber).toBeUndefined();
    const ok = schema.safeParse({ ...base, orderNumber: ' 123 ' });
    expect(ok.success && ok.data.orderNumber).toBe('123');
    expect(codes({ ...base, orderNumber: 'abc' })).toContain('ORDER_NUMBER_INVALID');
    expect(codes({ ...base, orderNumber: '1234567890' })).toContain('ORDER_NUMBER_INVALID');
  });
  it('limits the description length', () => {
    expect(codes({ ...base, description: 'a'.repeat(2001) })).toContain('DESCRIPTION_TOO_LONG');
    expect(schema.safeParse({ ...base, description: 'a'.repeat(2000) }).success).toBe(true);
  });
  it('validates productId', () => {
    expect(schema.safeParse({ ...base, productId: 5 }).success).toBe(true);
    expect(schema.safeParse({ ...base, productId: 0 }).success).toBe(false);
    expect(schema.safeParse({ ...base, productId: 1.5 }).success).toBe(false);
  });
  it('rejects non-object input', () => {
    expect(schema.safeParse(null).success).toBe(false);
  });
  it('exposes error codes and reason helpers', () => {
    expect(CASE_INPUT_ERROR_CODES).toContain('ORDER_NUMBER_INVALID');
    expect(reasonsForType('return')).toContain('changed mind');
    expect(reasonsForType('complaint')).toContain('battery issue');
    expect(isReasonCompatible('return', 'battery issue')).toBe(false);
    expect(isReasonCompatible('complaint', 'battery issue')).toBe(true);
  });
});
