import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  KNOWN_ISSUES,
  PRODUCT_CARDS,
  cardForProduct,
  evaluateDateCondition,
  issuesForProduct,
} from '@/domain/known-issues';

const KB_DIR =
  process.env.KB_DIR ??
  path.resolve(__dirname, '../../../../../course-materials/exercise-data/kb');

function readCard(file: string): string {
  return readFileSync(path.join(KB_DIR, file), 'utf8').replace(/\r\n/g, '\n');
}

function knownIssuesSection(card: string): string {
  const match = /^## Znane problemy[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(card);
  if (!match) throw new Error('card has no Znane problemy section');
  return match[1];
}

function issue(id: string) {
  const found = KNOWN_ISSUES.find((i) => i.issueId === id);
  if (!found) throw new Error(`missing issue ${id}`);
  return found;
}

describe('registry vs product cards (TAC-001-09)', () => {
  const files = readdirSync(KB_DIR).filter((f) => f.endsWith('.md')).sort();

  it('has exactly one PRODUCT_CARDS entry per card file and vice versa', () => {
    expect(files).toHaveLength(12);
    expect(PRODUCT_CARDS.map((c) => c.cardFile).sort()).toEqual(files);
  });

  it('card entries match the ID w bazie and title of their file', () => {
    for (const card of PRODUCT_CARDS) {
      const text = readCard(card.cardFile);
      const id = /^- \*\*ID w bazie:\*\* (\d+)/m.exec(text);
      expect(id, card.cardFile).not.toBeNull();
      expect(Number(id![1]), card.cardFile).toBe(card.productId);
      expect(text.startsWith(`# ${card.productName} - karta produktu`), card.cardFile).toBe(true);
    }
  });

  it('every issue quote is a substring of its card Znane problemy section', () => {
    expect(KNOWN_ISSUES).toHaveLength(9);
    for (const i of KNOWN_ISSUES) {
      const card = PRODUCT_CARDS.find((c) => c.productId === i.productId);
      expect(card, i.issueId).toBeDefined();
      expect(card!.cardFile).toBe(i.cardFile);
      expect(card!.productName).toBe(i.productName);
      expect(i.cardQuote.length).toBeGreaterThan(0);
      expect(knownIssuesSection(readCard(i.cardFile)).includes(i.cardQuote), i.issueId).toBe(true);
    }
  });

  it('issue ids are unique', () => {
    expect(new Set(KNOWN_ISSUES.map((i) => i.issueId)).size).toBe(KNOWN_ISSUES.length);
  });
});

describe('registry rows', () => {
  it('matches PRD 8.3 classifications and remedies', () => {
    const rows = KNOWN_ISSUES.map((i) => [i.issueId, i.classification, i.remedy]);
    expect(rows).toEqual([
      ['nexon-x15-battery', 'qualifying', 'battery_or_device_replacement'],
      ['nexon-x15-creator-battery-not-affected', 'informational', 'none'],
      ['aurix-probook-14-oled-flicker', 'not_qualifying', 'firmware_update'],
      ['aurix-view-27q-dead-subpixels', 'not_qualifying', 'within_norm'],
      ['pixelon-p9-pro-back-glass', 'user_damage', 'paid_repair_offer'],
      ['velar-watch-2-diving', 'user_damage', 'none'],
      ['sonicwave-anc-700-earcup-crackle', 'qualifying', 'unit_replacement'],
      ['nexon-x13-air-hinges', 'informational', 'none'],
      ['nexon-tab-s8-stylus-separate', 'informational', 'none'],
    ]);
  });
});

describe('evaluateDateCondition', () => {
  it('Nexon X15 battery applies from 2025-10-01', () => {
    const x15 = issue('nexon-x15-battery');
    expect(evaluateDateCondition(x15, '2025-09-30')).toBe(false);
    expect(evaluateDateCondition(x15, '2025-10-01')).toBe(true);
  });
  it('SonicWave crackle applies up to 2024-10-31', () => {
    const sw = issue('sonicwave-anc-700-earcup-crackle');
    expect(evaluateDateCondition(sw, '2024-10-31')).toBe(true);
    expect(evaluateDateCondition(sw, '2024-11-01')).toBe(false);
  });
  it('returns not_applicable without a condition', () => {
    expect(evaluateDateCondition(issue('pixelon-p9-pro-back-glass'), '2026-01-01')).toBe(
      'not_applicable',
    );
  });
});

describe('lookups', () => {
  it('Pixelon P9 Lite (6) has a card and no issues', () => {
    expect(cardForProduct(6)?.productName).toBe('Pixelon P9 Lite');
    expect(issuesForProduct(6)).toEqual([]);
  });
  it('unknown product has no card', () => {
    expect(cardForProduct(999)).toBeNull();
  });
  it('returns issues for a product', () => {
    expect(issuesForProduct(1).map((i) => i.issueId)).toEqual(['nexon-x15-battery']);
  });
});
