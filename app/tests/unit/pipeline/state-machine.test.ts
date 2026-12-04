import { describe, expect, it } from 'vitest';
import type { StepName, StepStatus } from '@/domain/types';
import { ApiError } from '@/server/http/errors';
import { assertCanRun, assertCanSkip } from '@/server/pipeline/state-machine';

const states = (image: StepStatus, jev: StepStatus = 'pending', agent: StepStatus = 'pending'): Record<StepName, StepStatus> => ({
  image_analysis: image,
  jev,
  agent,
});

function codeOf(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    if (e instanceof ApiError) return `${e.status} ${e.code}`;
    throw e;
  }
}

describe('assertCanRun', () => {
  it('allows image_analysis from pending and failed, rejects done, skipped and running', () => {
    expect(codeOf(() => assertCanRun('image_analysis', states('pending'), 'open'))).toBeNull();
    expect(codeOf(() => assertCanRun('image_analysis', states('failed'), 'open'))).toBeNull();
    expect(codeOf(() => assertCanRun('image_analysis', states('done'), 'open'))).toBe('409 STEP_ORDER');
    expect(codeOf(() => assertCanRun('image_analysis', states('skipped'), 'open'))).toBe('409 STEP_ORDER');
    expect(codeOf(() => assertCanRun('image_analysis', states('running'), 'open'))).toBe('409 STEP_RUNNING');
  });

  it('requires image_analysis done or skipped before jev', () => {
    expect(codeOf(() => assertCanRun('jev', states('pending'), 'open'))).toBe('409 STEP_ORDER');
    expect(codeOf(() => assertCanRun('jev', states('failed'), 'open'))).toBe('409 STEP_ORDER');
    expect(codeOf(() => assertCanRun('jev', states('done'), 'open'))).toBeNull();
    expect(codeOf(() => assertCanRun('jev', states('skipped'), 'open'))).toBeNull();
  });

  it('allows a jev re-run after done but not while running', () => {
    expect(codeOf(() => assertCanRun('jev', states('done', 'done'), 'open'))).toBeNull();
    expect(codeOf(() => assertCanRun('jev', states('done', 'running'), 'open'))).toBe('409 STEP_RUNNING');
  });

  it('rejects everything on a closed case', () => {
    expect(codeOf(() => assertCanRun('image_analysis', states('pending'), 'closed'))).toBe('409 CASE_CLOSED');
    expect(codeOf(() => assertCanRun('jev', states('done', 'done'), 'closed'))).toBe('409 CASE_CLOSED');
  });
});

describe('assertCanSkip', () => {
  it('allows pending and failed steps whose prerequisite is satisfied', () => {
    expect(codeOf(() => assertCanSkip('image_analysis', states('pending'), 'open'))).toBeNull();
    expect(codeOf(() => assertCanSkip('image_analysis', states('failed'), 'open'))).toBeNull();
    expect(codeOf(() => assertCanSkip('jev', states('skipped', 'failed'), 'open'))).toBeNull();
    expect(codeOf(() => assertCanSkip('agent', states('done', 'skipped', 'pending'), 'open'))).toBeNull();
  });

  it('rejects a done step with 409 and a running step with STEP_RUNNING', () => {
    expect(codeOf(() => assertCanSkip('image_analysis', states('done'), 'open'))).toBe('409 STEP_ORDER');
    expect(codeOf(() => assertCanSkip('jev', states('done', 'done'), 'open'))).toBe('409 STEP_ORDER');
    expect(codeOf(() => assertCanSkip('image_analysis', states('running'), 'open'))).toBe('409 STEP_RUNNING');
  });

  it('keeps the step order: no skipping jev before image_analysis, agent before jev', () => {
    expect(codeOf(() => assertCanSkip('jev', states('pending'), 'open'))).toBe('409 STEP_ORDER');
    expect(codeOf(() => assertCanSkip('agent', states('done', 'pending'), 'open'))).toBe('409 STEP_ORDER');
    expect(codeOf(() => assertCanSkip('agent', states('done', 'failed'), 'open'))).toBe('409 STEP_ORDER');
  });

  it('rejects a closed case', () => {
    expect(codeOf(() => assertCanSkip('image_analysis', states('pending'), 'closed'))).toBe('409 CASE_CLOSED');
  });
});
