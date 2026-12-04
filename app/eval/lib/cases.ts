// Loads eval/cases.jsonl (schema is validated by tests/unit/eval/coverage.test.ts) and applies the EVAL_CASES subset filter.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { EvalCaseDef } from './types';

export const CASES_PATH = fileURLToPath(new URL('../cases.jsonl', import.meta.url));
export const IMAGES_DIR = fileURLToPath(new URL('../../../assets/example-images/', import.meta.url));

export function loadCases(path: string = CASES_PATH): EvalCaseDef[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line, i) => {
      try {
        return JSON.parse(line) as EvalCaseDef;
      } catch {
        throw new Error(`cases.jsonl, linia ${i + 1}: nieprawidłowy JSON`);
      }
    });
}

/** `EVAL_CASES=E01,E21`: unknown ids are an error (a typo must not silently shrink the run). */
export function selectCases(all: EvalCaseDef[], filter: string | undefined): { cases: EvalCaseDef[]; subset: boolean } {
  const ids = (filter ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  if (ids.length === 0) return { cases: all, subset: false };
  const unknown = ids.filter((id) => !all.some((c) => c.id === id));
  if (unknown.length > 0) throw new Error(`EVAL_CASES: nieznane przypadki ${unknown.join(', ')}`);
  return { cases: all.filter((c) => ids.includes(c.id)), subset: true };
}
