import { describe, expect, it } from 'vitest';
import { searchProductCards } from '@/server/kb';

describe('searchProductCards', () => {
  it('finds the Nexon X15 "Znane problemy" section first for "bateria"', () => {
    const [top] = searchProductCards('bateria');
    expect(top?.file).toBe('nexon-x15.md');
    expect(top?.heading).toContain('Znane problemy');
  });

  it('treats "baterią" like "bateria" (Polish diacritics stripped from the query)', () => {
    const [top] = searchProductCards('baterią');
    expect(top?.file).toBe('nexon-x15.md');
    expect(top?.heading).toContain('Znane problemy');
  });

  it('finds the Pixelon P9 Pro card for "Pixelon P9 Pro szkło"', () => {
    const results = searchProductCards('Pixelon P9 Pro szkło');
    expect(results[0]?.file).toBe('pixelon-p9-pro.md');
  });

  it('returns no results for an unknown term', () => {
    expect(searchProductCards('xyz123')).toEqual([]);
  });

  it('returns no results for an empty query', () => {
    expect(searchProductCards('')).toEqual([]);
    expect(searchProductCards('   ')).toEqual([]);
  });

  it('returns at most 3 sections by default and honours limit', () => {
    expect(searchProductCards('bateria').length).toBeLessThanOrEqual(3);
    expect(searchProductCards('bateria', { limit: 1 })).toHaveLength(1);
  });

  it('throws RangeError QUERY_TOO_LONG for a 201-character query', () => {
    expect(() => searchProductCards('a'.repeat(201))).toThrow(RangeError);
    expect(() => searchProductCards('a'.repeat(201))).toThrow('QUERY_TOO_LONG');
  });

  it('accepts a 200-character query', () => {
    expect(() => searchProductCards('bateria '.repeat(25).slice(0, 200))).not.toThrow();
  });
});
