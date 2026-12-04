import { describe, expect, it } from 'vitest';
import type { JevJudgment, JevKey, RuleResults, Thresholds } from '@/domain/types';
import { chooseThreshold, runSweep, thresholdGrid, thresholdsFor, type SweepRow } from '../../../eval/lib/sweep';
import type { CaseResult } from '../../../eval/lib/types';

const CONFIGURED: Thresholds = { known_issue_match: 0.8, user_caused_damage: 0.8, recommended_decision: 0.8, next_step: 0.8 };

function rules(over: Partial<RuleResults['derived']> = {}): RuleResults {
  return {
    businessDate: '2026-07-01',
    effectivePurchaseDate: '2026-06-01',
    items: [],
    knownIssues: [],
    derived: {
      orderState: 'verified_completed',
      orderStatus: 'completed',
      daysSincePurchase: 30,
      returnWindow: 'closed',
      warranty: 'active',
      transportWindow: 'not_applicable',
      productCard: 'present',
      ...over,
    },
  };
}

function judgments(recommended: string, probability: number): JevJudgment[] {
  const base = { asked: true, distribution: null, confidence: null, threshold: 0.8, belowThreshold: false };
  return [
    { ...base, key: 'known_issue_match', value: false, probability: 0.9 },
    { ...base, key: 'user_caused_damage', value: false, probability: 0.9 },
    { ...base, key: 'recommended_decision', value: recommended, probability },
    { ...base, key: 'next_step', value: 'decide_automatically', probability: 0.9 },
  ];
}

const STEPS = { image_analysis: 'done', jev: 'done', agent: 'done' } as const;

/** A late "wrong item delivered" return: after the window the decision comes from Jev only above its threshold (R3). */
function lateWrongItem(id: string, probability: number): CaseResult {
  return {
    id,
    title: id,
    caseType: 'return',
    reasonCategory: 'wrong item delivered',
    tags: [],
    expected: { decision: 'accept', routingAnyOf: ['human'], ruleIds: ['R3'] },
    dbCaseId: 1,
    proposal: null,
    policy: null,
    hardDecision: null,
    policyInputs: { caseType: 'return', reasonCategory: 'wrong item delivered', rules: rules(), jev: judgments('accept', probability), imageAnalysis: null, steps: { ...STEPS } },
    jevRun: null,
    timings: { firstTokenSec: null, endSec: null },
    stepFailures: [],
    streamErrors: [],
  };
}

/** An expired-warranty complaint: C1 hard reject whatever Jev says. */
function expiredWarranty(id: string): CaseResult {
  return {
    ...lateWrongItem(id, 0.9),
    caseType: 'complaint',
    reasonCategory: 'screen defect',
    expected: { decision: 'reject', routingAnyOf: ['ready'], ruleIds: ['C1'] },
    policyInputs: { caseType: 'complaint', reasonCategory: 'screen defect', rules: rules({ warranty: 'expired' }), jev: judgments('accept', 0.9), imageAnalysis: null, steps: { ...STEPS } },
  };
}

describe('thresholdGrid', () => {
  it('runs from 0.50 to 0.95 in steps of 0.05 without float noise', () => {
    const grid = thresholdGrid();
    expect(grid).toHaveLength(10);
    expect(grid[0]).toBe(0.5);
    expect(grid[1]).toBe(0.55);
    expect(grid.at(-1)).toBe(0.95);
  });
});

describe('thresholdsFor', () => {
  it('applies the value to all four keys for scope "all"', () => {
    expect(thresholdsFor('all', 0.6, CONFIGURED)).toEqual({ known_issue_match: 0.6, user_caused_damage: 0.6, recommended_decision: 0.6, next_step: 0.6 });
  });

  it('holds the other keys at the configured value for a per-key scope', () => {
    const key: JevKey = 'recommended_decision';
    const configured: Thresholds = { known_issue_match: 0.7, user_caused_damage: 0.9, recommended_decision: 0.8, next_step: 0.6 };
    expect(thresholdsFor(key, 0.55, configured)).toEqual({ known_issue_match: 0.7, user_caused_damage: 0.9, recommended_decision: 0.55, next_step: 0.6 });
  });
});

describe('chooseThreshold', () => {
  const row = (threshold: number, decisionAccuracy: number, hardRuleAccuracy = 1): SweepRow => ({
    scope: 'all',
    threshold,
    decisionAccuracy,
    hardRuleAccuracy,
    humanShare: 0,
    fixedCount: 10,
    hardCount: 2,
  });

  it('picks the maximum decision accuracy', () => {
    expect(chooseThreshold([row(0.5, 0.7), row(0.6, 0.9), row(0.7, 0.8)])).toBe(0.6);
  });

  it('breaks ties toward the higher threshold', () => {
    expect(chooseThreshold([row(0.5, 0.9), row(0.6, 0.9), row(0.7, 0.8), row(0.8, 0.9)])).toBe(0.8);
  });

  it('excludes thresholds whose hard-rule accuracy is below 100 %', () => {
    expect(chooseThreshold([row(0.5, 0.95, 0.5), row(0.6, 0.8), row(0.7, 0.7)])).toBe(0.6);
  });

  it('returns null when no threshold keeps hard-rule accuracy at 100 %', () => {
    expect(chooseThreshold([row(0.5, 0.9, 0.9), row(0.6, 0.9, 0.5)])).toBeNull();
  });
});

describe('runSweep (pure policy over stored judgments)', () => {
  const cases = [lateWrongItem('A', 0.7), lateWrongItem('B', 0.9), expiredWarranty('H')];
  const sweep = runSweep(cases, CONFIGURED);
  const at = (t: number) => sweep.all.find((r) => r.threshold === t)!;

  it('re-applies decide per threshold: a late R3 accept needs probability >= threshold', () => {
    // A (p=0.7) and B (p=0.9) are accepted at 0.70, only B at 0.75; the hard case is always correct.
    expect(at(0.7).decisionAccuracy).toBeCloseTo(1);
    expect(at(0.75).decisionAccuracy).toBeCloseTo(2 / 3);
    expect(at(0.9).decisionAccuracy).toBeCloseTo(2 / 3);
    expect(at(0.95).decisionAccuracy).toBeCloseTo(1 / 3);
    expect(at(0.7).hardRuleAccuracy).toBe(1);
    expect(at(0.7).hardCount).toBe(1);
    expect(at(0.7).fixedCount).toBe(3);
  });

  it('reports the share routed to a human', () => {
    // Every late R3 case is escalated to a human; the hard-rule case stays "ready".
    expect(at(0.5).humanShare).toBeCloseTo(2 / 3);
  });

  it('chooses the highest threshold among the best (tie goes up)', () => {
    expect(sweep.chosen.all).toBe(0.7);
  });

  it('sweeps each key alone while the others stay at the configured value', () => {
    const rec = sweep.perKey.recommended_decision;
    expect(rec.map((r) => r.threshold)).toEqual(thresholdGrid());
    expect(rec.every((r) => r.scope === 'recommended_decision')).toBe(true);
    expect(rec.find((r) => r.threshold === 0.7)!.decisionAccuracy).toBeCloseTo(1);
    // known_issue_match does not influence a late R3 decision: accuracy is flat, so the tie goes to the highest threshold
    const known = sweep.perKey.known_issue_match;
    expect(new Set(known.map((r) => r.decisionAccuracy)).size).toBe(1);
    expect(sweep.chosen.perKey.known_issue_match).toBe(0.95);
    expect(sweep.chosen.perKey.recommended_decision).toBe(0.7);
  });

  it('skips cases without stored inputs (a failed run) instead of inventing them', () => {
    const broken: CaseResult = { ...lateWrongItem('X', 0.9), policyInputs: null };
    const s = runSweep([broken, lateWrongItem('A', 0.7)], CONFIGURED);
    expect(s.skippedCaseIds).toEqual(['X']);
    expect(s.all[0].fixedCount).toBe(1);
  });
});
