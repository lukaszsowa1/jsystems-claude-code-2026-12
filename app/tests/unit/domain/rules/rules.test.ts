import { describe, expect, it } from 'vitest';
import { evaluateRules, type RuleFacts } from '@/domain/rules';
import type { RuleId } from '@/domain/types';

const BD = '2026-07-01';

function facts(over: Partial<RuleFacts> = {}): RuleFacts {
  return {
    orderState: 'verified_completed',
    orderStatus: 'completed',
    productId: 6,
    effectivePurchaseDate: '2026-06-17',
    caseType: 'return',
    reasonCategory: 'changed mind',
    productKnown: true,
    ...over,
  };
}

function item(r: ReturnType<typeof evaluateRules>, id: RuleId) {
  const it = r.items.find((i) => i.ruleId === id);
  if (!it) throw new Error(`missing ${id}`);
  return it;
}

describe('evaluateRules', () => {
  it('orders items as specified and echoes dates', () => {
    const r = evaluateRules(facts(), BD);
    expect(r.items.map((i) => i.ruleId)).toEqual([
      'ORDER',
      'DAYS_SINCE_PURCHASE',
      'RETURN_WINDOW',
      'WARRANTY',
      'TRANSPORT_WINDOW',
      'PRODUCT_CARD',
      'KNOWN_ISSUES',
    ]);
    expect(r.businessDate).toBe(BD);
    expect(r.effectivePurchaseDate).toBe('2026-06-17');
  });

  describe('return window (AC-12, AC-13)', () => {
    it('14 days is open', () => {
      const r = evaluateRules(facts({ effectivePurchaseDate: '2026-06-17' }), BD);
      expect(r.derived.daysSincePurchase).toBe(14);
      expect(r.derived.returnWindow).toBe('open');
      expect(item(r, 'DAYS_SINCE_PURCHASE')).toMatchObject({ status: 'pass', value: 14, labelPl: '14 dni od zakupu' });
      expect(item(r, 'RETURN_WINDOW')).toMatchObject({
        status: 'pass',
        labelPl: '14 dni — w terminie zwrotu',
      });
    });
    it('15 days is closed', () => {
      const r = evaluateRules(facts({ effectivePurchaseDate: '2026-06-16' }), BD);
      expect(r.derived.daysSincePurchase).toBe(15);
      expect(r.derived.returnWindow).toBe('closed');
      expect(item(r, 'RETURN_WINDOW')).toMatchObject({
        status: 'fail',
        labelPl: '15 dni — po terminie zwrotu',
      });
    });
    it('complaint is not_applicable', () => {
      const r = evaluateRules(
        facts({ caseType: 'complaint', reasonCategory: 'battery issue', effectivePurchaseDate: '2026-01-01' }),
        BD,
      );
      expect(r.derived.returnWindow).toBe('not_applicable');
      expect(item(r, 'RETURN_WINDOW').status).toBe('not_applicable');
    });
  });

  describe('warranty (AC-14)', () => {
    it('2024-07-01 active', () => {
      const r = evaluateRules(facts({ effectivePurchaseDate: '2024-07-01' }), BD);
      expect(r.derived.warranty).toBe('active');
      expect(item(r, 'WARRANTY')).toMatchObject({ status: 'pass', labelPl: 'Gwarancja aktywna (do 2026-07-01)' });
    });
    it('2024-06-30 expired', () => {
      const r = evaluateRules(facts({ effectivePurchaseDate: '2024-06-30' }), BD);
      expect(r.derived.warranty).toBe('expired');
      expect(item(r, 'WARRANTY')).toMatchObject({ status: 'fail', labelPl: 'Gwarancja wygasła (2026-06-30)' });
    });
    it('leap-day purchase clamps to 2026-02-28', () => {
      const p = '2024-02-29';
      expect(evaluateRules(facts({ effectivePurchaseDate: p }), '2026-02-28').derived.warranty).toBe('active');
      expect(evaluateRules(facts({ effectivePurchaseDate: p }), '2026-03-01').derived.warranty).toBe('expired');
    });
    it('is computed for complaints too', () => {
      const c = evaluateRules(facts({ caseType: 'complaint', reasonCategory: 'battery issue' }), BD);
      expect(c.derived.warranty).toBe('active');
    });
  });

  describe('order states (ADR-005 section 3)', () => {
    it('verified_completed', () => {
      const r = evaluateRules(facts(), BD);
      expect(item(r, 'ORDER')).toEqual({
        ruleId: 'ORDER',
        status: 'pass',
        code: 'verified_completed',
        value: 'completed',
        labelPl: 'Zamówienie zweryfikowane — zrealizowane',
      });
    });
    it('verified_not_completed keeps status value', () => {
      const r = evaluateRules(facts({ orderState: 'verified_not_completed', orderStatus: 'cancelled' }), BD);
      expect(item(r, 'ORDER')).toEqual({
        ruleId: 'ORDER',
        status: 'fail',
        code: 'verified_not_completed',
        value: 'cancelled',
        labelPl: 'Zamówienie zweryfikowane — niezrealizowane (status: cancelled)',
      });
      expect(r.derived.orderStatus).toBe('cancelled');
      expect(r.derived.orderState).toBe('verified_not_completed');
    });
    it('not_found', () => {
      const r = evaluateRules(facts({ orderState: 'not_found', orderStatus: null }), BD);
      expect(item(r, 'ORDER')).toEqual({
        ruleId: 'ORDER',
        status: 'not_verified',
        code: 'not_found',
        value: null,
        labelPl: 'Nie znaleziono zamówienia',
      });
    });
    it('not_provided', () => {
      const r = evaluateRules(facts({ orderState: 'not_provided', orderStatus: null }), BD);
      expect(item(r, 'ORDER')).toEqual({
        ruleId: 'ORDER',
        status: 'not_verified',
        code: 'not_provided',
        value: null,
        labelPl: 'Nie podano numeru zamówienia',
      });
    });
  });

  describe('transport window', () => {
    const t = (date: string) =>
      evaluateRules(
        facts({ caseType: 'complaint', reasonCategory: 'damaged in transport', effectivePurchaseDate: date }),
        BD,
      );
    it('14 days within', () => {
      expect(t('2026-06-17').derived.transportWindow).toBe('within');
      expect(item(t('2026-06-17'), 'TRANSPORT_WINDOW').status).toBe('pass');
    });
    it('15 days outside', () => {
      expect(t('2026-06-16').derived.transportWindow).toBe('outside');
      expect(item(t('2026-06-16'), 'TRANSPORT_WINDOW').status).toBe('fail');
    });
    it('other reasons not_applicable', () => {
      const r = evaluateRules(facts({ caseType: 'complaint', reasonCategory: 'battery issue' }), BD);
      expect(r.derived.transportWindow).toBe('not_applicable');
      expect(item(r, 'TRANSPORT_WINDOW').status).toBe('not_applicable');
    });
  });

  describe('product card and known issues', () => {
    it('X15 date condition boundary', () => {
      const before = evaluateRules(facts({ productId: 1, effectivePurchaseDate: '2025-09-30' }), BD);
      const on = evaluateRules(facts({ productId: 1, effectivePurchaseDate: '2025-10-01' }), BD);
      expect(before.knownIssues.find((i) => i.issueId === 'nexon-x15-battery')?.dateConditionMet).toBe(false);
      expect(on.knownIssues.find((i) => i.issueId === 'nexon-x15-battery')?.dateConditionMet).toBe(true);
      expect(item(on, 'PRODUCT_CARD')).toMatchObject({ status: 'pass', value: 'nexon-x15.md' });
      expect(on.derived.productCard).toBe('present');
      expect(item(on, 'KNOWN_ISSUES')).toMatchObject({ status: 'pass', value: 1 });
    });
    it('SonicWave on-or-before boundary', () => {
      const a = evaluateRules(facts({ productId: 9, effectivePurchaseDate: '2024-10-31' }), BD);
      const b = evaluateRules(facts({ productId: 9, effectivePurchaseDate: '2024-11-01' }), BD);
      expect(a.knownIssues[0]?.dateConditionMet).toBe(true);
      expect(b.knownIssues[0]?.dateConditionMet).toBe(false);
    });
    it('X15 Creator has informational issue only', () => {
      const r = evaluateRules(facts({ productId: 12 }), BD);
      expect(r.knownIssues).toHaveLength(1);
      expect(r.knownIssues[0]).toMatchObject({ classification: 'informational', dateConditionMet: 'not_applicable' });
      expect(r.knownIssues.some((i) => i.classification === 'qualifying')).toBe(false);
    });
    it('P9 Lite: card present, no issues', () => {
      const r = evaluateRules(facts({ productId: 6 }), BD);
      expect(r.derived.productCard).toBe('present');
      expect(r.knownIssues).toEqual([]);
      expect(item(r, 'KNOWN_ISSUES').status).toBe('not_applicable');
    });
    it('product without card', () => {
      const r = evaluateRules(facts({ productId: 9999 }), BD);
      expect(r.derived.productCard).toBe('absent');
      expect(item(r, 'PRODUCT_CARD')).toMatchObject({
        status: 'not_applicable',
        labelPl: 'brak karty produktu — brak danych o znanych problemach',
      });
      expect(item(r, 'KNOWN_ISSUES').status).toBe('not_applicable');
      expect(r.knownIssues).toEqual([]);
    });
    it('productKnown false', () => {
      const r = evaluateRules(facts({ productId: null, productKnown: false }), BD);
      expect(r.derived.productCard).toBe('product_unknown');
      expect(item(r, 'PRODUCT_CARD').status).toBe('not_applicable');
      expect(item(r, 'KNOWN_ISSUES').status).toBe('not_applicable');
    });
    it('known issue result carries registry fields', () => {
      const r = evaluateRules(facts({ productId: 1, effectivePurchaseDate: '2025-10-01' }), BD);
      expect(r.knownIssues[0]).toMatchObject({
        issueId: 'nexon-x15-battery',
        productId: 1,
        cardFile: 'nexon-x15.md',
        classification: 'qualifying',
        remedy: 'battery_or_device_replacement',
        dateCondition: { kind: 'purchasedOnOrAfter', date: '2025-10-01' },
      });
      expect(r.knownIssues[0]?.cardQuote).toContain('Znany problem');
    });
  });

  it('uses the injected business date (no hidden clock)', () => {
    const a = evaluateRules(facts(), '2026-07-01');
    const b = evaluateRules(facts(), '2026-07-02');
    expect(a.derived.daysSincePurchase).toBe(14);
    expect(b.derived.daysSincePurchase).toBe(15);
    expect(b.derived.returnWindow).toBe('closed');
    expect(b.businessDate).toBe('2026-07-02');
  });
});
