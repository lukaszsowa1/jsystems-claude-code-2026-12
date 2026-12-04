import { describe, expect, it } from 'vitest';
import { PRODUCT_CARDS } from '@/domain/known-issues';
import { loadCards } from '@/server/kb';

describe('loadCards', () => {
  const cards = loadCards();

  it('loads every product card from KB_DIR', () => {
    const files = new Set(cards.map((c) => c.file));
    expect(files.size).toBe(PRODUCT_CARDS.length);
    for (const product of PRODUCT_CARDS) expect(files.has(product.cardFile)).toBe(true);
  });

  it('every card has a section with heading containing "Znane problemy"', () => {
    for (const product of PRODUCT_CARDS) {
      const headings = cards.filter((c) => c.file === product.cardFile).map((c) => c.heading);
      expect(headings.some((h) => h.includes('Znane problemy')), product.cardFile).toBe(true);
    }
  });

  it('keeps the title section as the first section of each card', () => {
    const nexon = cards.filter((c) => c.file === 'nexon-x15.md');
    expect(nexon[0]?.heading).toBe('Nexon X15 - karta produktu');
    expect(nexon[0]?.text).toContain('Kategoria');
  });

  it('parses productId from "ID w bazie" and matches the known-issues registry', () => {
    for (const product of PRODUCT_CARDS) {
      const sections = cards.filter((c) => c.file === product.cardFile);
      expect(sections.length).toBeGreaterThan(1);
      for (const section of sections) {
        expect(section.productId).toBe(product.productId);
        expect(section.productName).toBe(product.productName);
      }
    }
  });

  it('splits the X15 card into its ## sections without the ## markers in the heading', () => {
    const headings = cards.filter((c) => c.file === 'nexon-x15.md').map((c) => c.heading);
    expect(headings).toContain('Specyfikacja');
    expect(headings).toContain('Gwarancja i zwroty');
    expect(headings.some((h) => h.startsWith('#'))).toBe(false);
  });

  it('returns the same cached array on repeated calls', () => {
    expect(loadCards()).toBe(cards);
  });
});
