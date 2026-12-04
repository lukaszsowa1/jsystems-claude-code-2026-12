import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

interface Manifest {
  currentPhase: string;
  phaseOrder: string[];
  stages: Array<{ name: string; requiredFrom: string }>;
}

const manifest: Manifest = JSON.parse(
  readFileSync(join(process.cwd(), 'tests', 'stages.json'), 'utf8'),
);

describe('tests/stages.json (ADR-005 D-51)', () => {
  it('has currentPhase listed in phaseOrder', () => {
    expect(manifest.phaseOrder).toContain(manifest.currentPhase);
  });

  it('has unique phases in phaseOrder', () => {
    expect(new Set(manifest.phaseOrder).size).toBe(manifest.phaseOrder.length);
  });

  it('uses only known phases in requiredFrom', () => {
    for (const stage of manifest.stages) {
      expect(manifest.phaseOrder, `stage ${stage.name}`).toContain(stage.requiredFrom);
    }
  });

  it('has unique stage names', () => {
    const names = manifest.stages.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('declares the stages of the one test command', () => {
    expect(manifest.stages.map((s) => s.name)).toEqual([
      'preflight',
      'lint',
      'typecheck',
      'vitest',
      'e2e',
      'eval',
    ]);
  });
});
