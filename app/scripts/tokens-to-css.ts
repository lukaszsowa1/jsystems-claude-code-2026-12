// Generates src/app/tokens.css (Tailwind 4 @theme) from assets/design-tokens.json (D-32, ADR-003 3.7).
// Usage: npx tsx scripts/tokens-to-css.ts [inputJson] [outputCss]
// Deterministic: keys are sorted, so running it twice produces identical files.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

type TokenTree = Record<string, unknown>;

const DEFAULT_INPUT = fileURLToPath(new URL('../../assets/design-tokens.json', import.meta.url));
const DEFAULT_OUTPUT = fileURLToPath(new URL('../src/app/tokens.css', import.meta.url));

/** camelCase or snake keys become kebab-case: primaryDark -> primary-dark, 2xl -> 2xl. */
function kebab(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function isLeaf(value: unknown): value is string | number {
  return typeof value === 'string' || typeof value === 'number';
}

/** Flattens { group: { name: value } } into sorted [name, value] pairs, keeping the group path. */
function flatten(tree: unknown, prefix: string[] = []): Array<[string, string]> {
  if (!tree || typeof tree !== 'object') return [];
  const entries = Object.entries(tree as TokenTree).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const out: Array<[string, string]> = [];
  for (const [key, value] of entries) {
    if (key.startsWith('$')) continue;
    const path = [...prefix, kebab(key)];
    if (isLeaf(value)) out.push([path.join('-'), String(value)]);
    else out.push(...flatten(value, path));
  }
  return out;
}

function section(tokens: TokenTree, key: string): unknown {
  return tokens[key] ?? {};
}

function typography(tokens: TokenTree): TokenTree {
  return section(tokens, 'typography') as TokenTree;
}

function block(lines: Array<[string, string]>, namePrefix: string): string[] {
  return lines.map(([name, value]) => `  --${namePrefix}${name}: ${value};`);
}

/** Builds the CSS text. Pure: no file I/O. */
export function generateTokensCss(tokens: TokenTree): string {
  const colors = flatten(section(tokens, 'colors')).map(([name, value]): [string, string] => [name, value]);
  // Gradients are not colours: they go to a plain custom property (Tailwind colour utilities cannot use them).
  const gradients = colors.filter(([name]) => name.startsWith('gradient-'));
  const plainColors = colors.filter(([name]) => !name.startsWith('gradient-'));
  const gradientLines = gradients.map(([name, value]): [string, string] => [name.slice('gradient-'.length), value]);

  const lines: string[] = [];
  lines.push('/* generated — do not edit. Source: assets/design-tokens.json (script: scripts/tokens-to-css.ts). */');
  lines.push('@theme {');
  lines.push('  /* colours: --color-<group>-<name> */');
  lines.push(...block(plainColors, 'color-'));
  lines.push('  /* radii: --radius-<name> */');
  lines.push(...block(flatten(section(tokens, 'borderRadius')), 'radius-'));
  lines.push('  /* shadows: --shadow-<name> */');
  lines.push(...block(flatten(section(tokens, 'shadows')), 'shadow-'));
  lines.push('  /* font sizes: --text-<name> */');
  lines.push(...block(flatten(typography(tokens).fontSize), 'text-'));
  lines.push('  /* font weights: --font-weight-<name> */');
  lines.push(...block(flatten(typography(tokens).fontWeights), 'font-weight-'));
  lines.push('  /* line heights: --leading-<name> */');
  lines.push(...block(flatten(typography(tokens).lineHeight), 'leading-'));
  lines.push('  /* letter spacing: --tracking-<name> */');
  lines.push(...block(flatten(typography(tokens).letterSpacing), 'tracking-'));
  lines.push('  /* spacing scale as plain custom properties (not the Tailwind spacing namespace): --space-<n> */');
  lines.push(...block(flatten(section(tokens, 'spacing')), 'space-'));
  lines.push('  /* gradients: --gradient-<name> */');
  lines.push(...block(gradientLines, 'gradient-'));
  lines.push('}');
  return `${lines.join('\n')}\n`;
}

/** Reads the token file and writes the CSS. */
export function writeTokensCss(inputPath: string = DEFAULT_INPUT, outputPath: string = DEFAULT_OUTPUT): void {
  const tokens = JSON.parse(readFileSync(inputPath, 'utf8')) as TokenTree;
  writeFileSync(outputPath, generateTokensCss(tokens), 'utf8');
}

// Run as a CLI only when executed directly (not when imported by tests).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2);
  writeTokensCss(input, output);
  console.log(`Wrote ${output ?? DEFAULT_OUTPUT}`);
}
