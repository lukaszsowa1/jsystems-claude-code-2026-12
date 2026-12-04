// Product-card knowledge base (PRD AC-37, ADR-000 section 4 `server/kb`, ADR-001 section 3.8).
// Loads product cards from KB_DIR (default: ../course-materials/exercise-data/kb relative to the
// app root), splits each card by `## ` headings and offers term search for the agent tool
// `search_product_cards`. No embeddings in the PoC.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { PRODUCT_CARDS } from '@/domain/known-issues';

export type CardSection = {
  file: string;
  productId: number | null;
  productName: string;
  heading: string;
  text: string;
};

const DEFAULT_KB_DIR = '../course-materials/exercise-data/kb';
const APP_PACKAGE_NAME = 'hsd-app';
const MAX_QUERY_LENGTH = 200;
const DEFAULT_LIMIT = 3;
const MIN_TOKEN_LENGTH = 3;
const EXACT_MATCH_MAX_LENGTH = 5;
const PREFIX_STRIP = 2;
const HEADING_WEIGHT = 3;
const NAME_WEIGHT = 2;
const TEXT_WEIGHT = 1;

const cache = new Map<string, CardSection[]>();

function isAppRoot(dir: string): boolean {
  const pkg = join(dir, 'package.json');
  if (!existsSync(pkg)) return false;
  try {
    return (JSON.parse(readFileSync(pkg, 'utf8')) as { name?: unknown }).name === APP_PACKAGE_NAME;
  } catch {
    return false;
  }
}

function findAppRoot(startDir: string): string {
  const start = resolve(startDir);
  let dir = start;
  for (;;) {
    if (isAppRoot(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}

function defaultKbDir(): string {
  const configured = process.env.KB_DIR?.trim();
  return resolve(findAppRoot(/* turbopackIgnore: true */ process.cwd()), configured ? configured : DEFAULT_KB_DIR);
}

function productNameFor(file: string, fallback: string): string {
  return PRODUCT_CARDS.find((p) => p.cardFile === file)?.productName ?? fallback;
}

/** Splits one card into sections: the title block (the `# ` line and everything before the first `## `), then one per `## ` heading. */
export function parseCard(file: string, markdown: string): CardSection[] {
  const lines = markdown.split(/\r?\n/);
  const titleLine = lines.find((l) => l.startsWith('# '))?.slice(2).trim() ?? file;
  const shortTitle = titleLine.replace(/\s+-\s+karta produktu$/i, '').trim();
  const idLine = lines.find((l) => /ID w bazie:/i.test(l));
  const idMatch = idLine?.match(/ID w bazie:\**\s*(\d+)/i);
  const productId = idMatch ? Number(idMatch[1]) : null;
  const productName = productNameFor(file, shortTitle);

  const sections: CardSection[] = [];
  let heading = titleLine;
  let body: string[] = [];
  let skippedH1 = false;
  const flush = () => {
    sections.push({ file, productId, productName, heading, text: body.join('\n').trim() });
  };

  for (const line of lines) {
    if (line.startsWith('## ')) {
      flush();
      heading = line.slice(3).trim();
      body = [];
    } else if (line.startsWith('# ') && !skippedH1) {
      skippedH1 = true; // the H1 is the title, not body text
    } else {
      body.push(line);
    }
  }
  flush();
  return sections;
}

/** Cached per directory. Files are read in file-name order; sections keep document order. */
export function loadCards(kbDir: string = defaultKbDir()): CardSection[] {
  const dir = resolve(kbDir);
  const cached = cache.get(dir);
  if (cached) return cached;
  const files = readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.md'))
    .sort();
  const sections = files.flatMap((file) => parseCard(file, readFileSync(join(dir, file), 'utf8')));
  cache.set(dir, sections);
  return sections;
}

const DIACRITICS: Record<string, string> = {
  ą: 'a',
  ć: 'c',
  ę: 'e',
  ł: 'l',
  ń: 'n',
  ó: 'o',
  ś: 's',
  ź: 'z',
  ż: 'z',
};

function normalize(text: string): string {
  return text.toLowerCase().replace(/[ąćęłńóśźż]/g, (ch) => DIACRITICS[ch] ?? ch);
}

/** Lower-cased, diacritics-stripped words of a text; tokens shorter than 3 characters are dropped. */
function words(text: string): string[] {
  return normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= MIN_TOKEN_LENGTH);
}

/**
 * A query token matches a card word when they are equal, or, for longer tokens, when the word starts
 * with the token minus a short inflection suffix (Polish: "bateria" matches "baterii"; cards have no diacritics).
 */
function matches(term: string, word: string): boolean {
  if (term.length <= EXACT_MATCH_MAX_LENGTH) return word === term;
  return word.startsWith(term.slice(0, -PREFIX_STRIP));
}

function occurrences(terms: string[], text: string): number {
  const cardWords = words(text);
  let count = 0;
  for (const term of terms) for (const word of cardWords) if (matches(term, word)) count++;
  return count;
}

export function searchProductCards(
  query: string,
  opts: { kbDir?: string; limit?: number } = {},
): CardSection[] {
  if (query.length > MAX_QUERY_LENGTH) throw new RangeError('QUERY_TOO_LONG');
  const terms = words(query);
  if (terms.length === 0) return [];
  const limit = opts.limit ?? DEFAULT_LIMIT;

  const scored = loadCards(opts.kbDir)
    .map((section, index) => ({
      section,
      index,
      score:
        HEADING_WEIGHT * occurrences(terms, section.heading) +
        TEXT_WEIGHT * occurrences(terms, section.text) +
        NAME_WEIGHT * occurrences(terms, section.productName),
    }))
    .filter((s) => s.score > 0);

  scored.sort((a, b) => b.score - a.score || a.section.file.localeCompare(b.section.file) || a.index - b.index);
  return scored.slice(0, limit).map((s) => s.section);
}
