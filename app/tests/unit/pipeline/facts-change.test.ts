import { describe, expect, it } from 'vitest';
import { describeFactsChange } from '@/server/pipeline/facts-change';

describe('describeFactsChange', () => {
  it('names the purchase date change and the new rule results', () => {
    const text = describeFactsChange({ purchaseDate: ['2026-06-10', '2026-06-20'] }, ['Termin zwrotu: otwarty']);
    expect(text).toBe('Zmieniono dane sprawy: data zakupu 2026-06-10 → 2026-06-20; nowe wyniki reguł: Termin zwrotu: otwarty');
  });

  it('lists several changes in order', () => {
    const text = describeFactsChange(
      { purchaseDate: ['2026-06-10', '2026-06-20'], orderNumber: [null, '3'], product: ['Nexon X15', 'Nexon X13 Air'] },
      ['A', 'B'],
    );
    expect(text).toBe(
      'Zmieniono dane sprawy: data zakupu 2026-06-10 → 2026-06-20, numer zamówienia brak → 3, produkt Nexon X15 → Nexon X13 Air; nowe wyniki reguł: A; B',
    );
  });
});
