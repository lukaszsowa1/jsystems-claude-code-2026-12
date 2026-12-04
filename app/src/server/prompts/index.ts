import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const cache = new Map<string, string>();

/** Loads `<app>/content/prompts/<name>.md` (cached). Throws on unknown or unsafe names. */
export function loadPrompt(name: string): string {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error(`Nieprawidłowa nazwa promptu: ${name}`);
  const cached = cache.get(name);
  if (cached !== undefined) return cached;
  const text = readFileSync(join(/* turbopackIgnore: true */ process.cwd(), 'content', 'prompts', `${name}.md`), 'utf8');
  cache.set(name, text);
  return text;
}
