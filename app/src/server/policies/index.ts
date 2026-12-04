// Company policy documents (PRD 8.3) given to the decision agent.
// Files live in <app root>/content/policies; the app root is the nearest directory
// (starting at /* turbopackIgnore: true */ process.cwd()) whose package.json is named "hsd-app".
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { CaseType } from '@/domain/types';

const FILES: Record<CaseType, string> = {
  return: 'returns-policy.md',
  complaint: 'complaints-policy.md',
};

const cache = new Map<CaseType, string>();

function isAppRoot(dir: string): boolean {
  const pkg = join(dir, 'package.json');
  if (!existsSync(pkg)) return false;
  try {
    return (JSON.parse(readFileSync(pkg, 'utf8')) as { name?: unknown }).name === 'hsd-app';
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

export function loadPolicy(type: CaseType): string {
  const cached = cache.get(type);
  if (cached !== undefined) return cached;
  const text = readFileSync(join(findAppRoot(/* turbopackIgnore: true */ process.cwd()), 'content', 'policies', FILES[type]), 'utf8');
  cache.set(type, text);
  return text;
}
