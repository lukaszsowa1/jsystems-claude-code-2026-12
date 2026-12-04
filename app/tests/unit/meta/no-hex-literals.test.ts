// TAC-003-04 (ADR-003 section 3.7, D-32): components use token classes, never hex colour literals.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const HEX = /#[0-9a-fA-F]{3,8}\b/g;
const SCAN_ROOTS = ['src/components', 'src/app'];
const FILE = /\.tsx$|\.ts$/;

function walk(dir: string, files: string[] = []): string[] {
  if (!existsSync(dir)) return files;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, files);
    else if (FILE.test(name)) files.push(path);
  }
  return files;
}

function hexMatches(): string[] {
  const matches: string[] = [];
  for (const scanRoot of SCAN_ROOTS) {
    for (const file of walk(join(root, scanRoot))) {
      // src/app/tokens.css is generated and is not scanned (only .ts/.tsx here).
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, index) => {
          for (const hit of line.match(HEX) ?? []) {
            matches.push(`${relative(root, file).replace(/\\/g, '/')}:${index + 1} ${hit}`);
          }
        });
    }
  }
  return matches;
}

describe('no hex colour literals in components (TAC-003-04)', () => {
  it('finds no #rrggbb / #rgb literals under src/components and src/app', () => {
    expect(hexMatches(), 'use token classes such as bg-brand-primary instead of hex literals').toEqual([]);
  });
});
