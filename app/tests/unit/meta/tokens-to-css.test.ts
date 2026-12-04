// D-32: scripts/tokens-to-css.ts generates src/app/tokens.css deterministically from assets/design-tokens.json.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { generateTokensCss, writeTokensCss } from '../../../scripts/tokens-to-css';

const tempDir = mkdtempSync(join(tmpdir(), 'hsd-tokens-'));
const tokensPath = join(process.cwd(), '..', 'assets', 'design-tokens.json');

afterAll(() => rmSync(tempDir, { recursive: true, force: true }));

describe('tokens-to-css generator', () => {
  it('writes identical output when run twice into a temp file', () => {
    const out = join(tempDir, 'tokens.css');
    writeTokensCss(tokensPath, out);
    const first = readFileSync(out, 'utf8');
    writeTokensCss(tokensPath, out);
    const second = readFileSync(out, 'utf8');
    expect(second).toBe(first);
  });

  it('emits a Tailwind @theme block with the brand colour and the generated-file header', () => {
    const css = generateTokensCss(JSON.parse(readFileSync(tokensPath, 'utf8')));
    expect(css.startsWith('/* generated')).toBe(true);
    expect(css).toContain('@theme {');
    expect(css).toContain('--color-brand-primary: #800000;');
    expect(css).toContain('--color-background-darker: #0B0F1A;');
    expect(css).toContain('--color-text-muted: #888888;');
    expect(css).toContain('--radius-full: 50px;');
    expect(css).toContain('--text-sm: 13px;');
    expect(css).toContain('--shadow-card: 0 8px 32px rgba(0, 0, 0, 0.12);');
  });

  it('sorts keys so the output does not depend on JSON key order', () => {
    const tokens = { colors: { brand: { warning: '#F57F17', primary: '#800000' } } };
    const reversed = { colors: { brand: { primary: '#800000', warning: '#F57F17' } } };
    expect(generateTokensCss(tokens)).toBe(generateTokensCss(reversed));
  });
});
