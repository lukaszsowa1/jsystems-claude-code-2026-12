// TAC-01a (ADR-000 section 10, D-09): the repository contains no LLM/Jev test doubles.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const SCAN_DIRS = ['src', 'tests', 'eval', 'scripts'];
const CODE_FILE = /\.(?:[cm]?[jt]sx?)$/;
const FORBIDDEN_FOLDERS = ['__fixtures__', 'recordings'];
const FORBIDDEN_DEPENDENCIES = ['msw', 'nock'];
const MODEL_MODULES = 'server\\/(?:openrouter|jev|image-analysis|agent)';

// This file mentions every forbidden pattern by design, so it is excluded from matching.
const SELF = relative(root, fileURLToPath(import.meta.url)).replace(/\\/g, '/');

interface Rule {
  name: string;
  pattern: RegExp;
}

const RULES: Rule[] = [
  {
    name: 'vi.mock of a model module',
    pattern: new RegExp(`\\bvi\\.mock\\(\\s*['"\`][^'"\`]*${MODEL_MODULES}`),
  },
  {
    name: 'jest.mock of a model module',
    pattern: new RegExp(`\\bjest\\.mock\\(\\s*['"\`][^'"\`]*${MODEL_MODULES}`),
  },
  { name: 'undici MockAgent', pattern: /\bMockAgent\b/ },
  { name: 'msw/nock import', pattern: /from\s+['"](?:msw|msw\/[^'"]*|nock)['"]|require\(\s*['"](?:msw|nock)['"]\s*\)/ },
  {
    name: 'custom fetch passed to createOpenRouter',
    pattern: /createOpenRouter\(\s*\{[^}]*\bfetch\s*:/,
  },
];

function walk(dir: string, visit: (path: string, isDir: boolean) => void): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.ledger' || entry === '.next') continue;
    const path = join(dir, entry);
    const isDir = statSync(path).isDirectory();
    visit(path, isDir);
    if (isDir) walk(path, visit);
  }
}

function findViolations(): string[] {
  const violations: string[] = [];
  for (const dir of SCAN_DIRS) {
    walk(join(root, dir), (path, isDir) => {
      const rel = relative(root, path).replace(/\\/g, '/');
      if (isDir) {
        if (dir === 'tests' && FORBIDDEN_FOLDERS.includes(rel.split('/').at(-1) ?? '')) {
          violations.push(`${rel}: forbidden folder under tests`);
        }
        return;
      }
      if (rel === SELF || !CODE_FILE.test(rel)) return;
      const text = readFileSync(path, 'utf8');
      for (const rule of RULES) {
        if (rule.pattern.test(text)) violations.push(`${rel}: ${rule.name}`);
      }
    });
  }

  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<
    string,
    Record<string, string> | undefined
  >;
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const name of Object.keys(pkg[section] ?? {})) {
      if (FORBIDDEN_DEPENDENCIES.includes(name)) {
        violations.push(`package.json: forbidden dependency ${name} (${section})`);
      }
    }
  }
  const pkgText = readFileSync(join(root, 'package.json'), 'utf8');
  if (/\bMockAgent\b/.test(pkgText)) violations.push('package.json: MockAgent');
  return violations;
}

describe('TAC-01a: no LLM/Jev test doubles', () => {
  it('finds no mocks, interceptors, recorded fixtures or custom fetch for model calls', () => {
    expect(findViolations()).toEqual([]);
  });
});
