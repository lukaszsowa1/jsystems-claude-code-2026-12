// Threshold sweep (ADR-001 section 3.10): pure, re-applies `decide` to the stored judgments of the same run.
// Accuracy is measured on the POLICY outcome (not the agent's proposal). No model calls.
import { decide } from '@/domain/policy';
import { JEV_KEYS, type JevJudgment, type JevKey, type PolicyOutcome, type Thresholds } from '@/domain/types';
import { isHardRuleCase } from './scoring';
import type { CaseResult } from './types';

export type SweepScope = 'all' | JevKey;

export interface SweepRow {
  scope: SweepScope;
  threshold: number;
  /** Policy decision == expected.decision over fixed-label cases. */
  decisionAccuracy: number;
  /** Same, over the hard-rule bucket (1 when the bucket is empty). */
  hardRuleAccuracy: number;
  /** Share of all swept cases whose policy routing is `human`. */
  humanShare: number;
  fixedCount: number;
  hardCount: number;
}

export interface SweepResult {
  all: SweepRow[];
  perKey: Record<JevKey, SweepRow[]>;
  chosen: { all: number | null; perKey: Record<JevKey, number | null> };
  /** Cases without stored policy inputs (a failed case): excluded, never invented. */
  skippedCaseIds: string[];
}

export function thresholdGrid(): number[] {
  return Array.from({ length: 10 }, (_, i) => Math.round((0.5 + i * 0.05) * 100) / 100);
}

export function thresholdsFor(scope: SweepScope, value: number, configured: Thresholds): Thresholds {
  const out = { ...configured };
  for (const key of JEV_KEYS) if (scope === 'all' || scope === key) out[key] = value;
  return out;
}

function withThresholds(jev: JevJudgment[], thresholds: Thresholds): JevJudgment[] {
  return jev.map((j) => ({
    ...j,
    threshold: thresholds[j.key],
    belowThreshold: j.probability === null ? j.belowThreshold : j.probability < thresholds[j.key],
  }));
}

export function policyAt(c: CaseResult, thresholds: Thresholds): PolicyOutcome {
  const inputs = c.policyInputs!;
  return decide({
    caseType: inputs.caseType,
    reasonCategory: inputs.reasonCategory,
    rules: inputs.rules,
    jev: inputs.jev ? withThresholds(inputs.jev, thresholds) : null,
    imageAnalysis: inputs.imageAnalysis,
    steps: inputs.steps,
    thresholds,
  });
}

function sweepRow(cases: CaseResult[], scope: SweepScope, threshold: number, configured: Thresholds): SweepRow {
  const thresholds = thresholdsFor(scope, threshold, configured);
  const outcomes = cases.map((c) => ({ c, outcome: policyAt(c, thresholds) }));
  const fixed = outcomes.filter(({ c }) => c.expected.decision !== null);
  const hard = fixed.filter(({ c }) => isHardRuleCase(c.expected));
  const correct = (list: typeof fixed) => list.filter(({ c, outcome }) => outcome.decision === c.expected.decision).length;
  return {
    scope,
    threshold,
    decisionAccuracy: fixed.length === 0 ? 0 : correct(fixed) / fixed.length,
    hardRuleAccuracy: hard.length === 0 ? 1 : correct(hard) / hard.length,
    humanShare: outcomes.length === 0 ? 0 : outcomes.filter(({ outcome }) => outcome.routing === 'human').length / outcomes.length,
    fixedCount: fixed.length,
    hardCount: hard.length,
  };
}

/** Lowest threshold keeping hard-rule accuracy at 100 % with maximal decision accuracy; ties go to the higher threshold. */
export function chooseThreshold(rows: SweepRow[]): number | null {
  const eligible = rows.filter((r) => r.hardRuleAccuracy === 1);
  if (eligible.length === 0) return null;
  const best = Math.max(...eligible.map((r) => r.decisionAccuracy));
  const winners = eligible.filter((r) => Math.abs(r.decisionAccuracy - best) < 1e-9);
  return Math.max(...winners.map((r) => r.threshold));
}

export function runSweep(results: CaseResult[], configured: Thresholds): SweepResult {
  const usable = results.filter((r) => r.policyInputs !== null);
  const skippedCaseIds = results.filter((r) => r.policyInputs === null).map((r) => r.id);
  const grid = thresholdGrid();
  const all = grid.map((t) => sweepRow(usable, 'all', t, configured));
  const perKey = {} as Record<JevKey, SweepRow[]>;
  const chosenKey = {} as Record<JevKey, number | null>;
  for (const key of JEV_KEYS) {
    perKey[key] = grid.map((t) => sweepRow(usable, key, t, configured));
    chosenKey[key] = chooseThreshold(perKey[key]);
  }
  return { all, perKey, chosen: { all: chooseThreshold(all), perKey: chosenKey }, skippedCaseIds };
}
