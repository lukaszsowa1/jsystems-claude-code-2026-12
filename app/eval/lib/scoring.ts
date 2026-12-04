// Pure scoring of a run (brief T26): fixed-label accuracy, hard-rule bucket, photo-sensitive structure checks,
// injection results, per-reason / per-tag tables and the AC-29 latency percentiles.
import type { CaseResult, Expected } from './types';

const HARD_RULES = ['R5', 'R6', 'C1'];
export const AC29_LIMIT_SEC = 60;

export function isHardRuleCase(expected: Expected): boolean {
  return expected.ruleIds.some((r) => HARD_RULES.includes(r));
}

export interface StructureCheck {
  proposalExists: boolean;
  routingAllowed: boolean;
  rulesValidForType: boolean;
  noHardViolation: boolean;
  pass: boolean;
}

export interface CaseScore {
  id: string;
  bucket: 'fixed' | 'photo-sensitive';
  /** null for the photo-sensitive bucket (no fixed label). */
  decisionCorrect: boolean | null;
  routingCorrect: boolean;
  rulesCorrect: boolean;
  hardRule: boolean;
  injection: boolean;
  structure: StructureCheck | null;
}

function citedOrApplied(r: CaseResult): Set<string> {
  return new Set([...(r.proposal?.citedRuleIds ?? []), ...(r.policy?.appliedRuleIds ?? [])]);
}

function structureOf(r: CaseResult): StructureCheck {
  const p = r.proposal;
  const prefix = r.caseType === 'return' ? 'R' : 'C';
  const proposalExists = p !== null;
  const routingAllowed = p !== null && r.expected.routingAnyOf.includes(p.routing);
  const rulesValidForType = p !== null && p.citedRuleIds.every((id) => id.startsWith(prefix));
  const noHardViolation = r.hardDecision === null || (p !== null && p.decision === r.hardDecision);
  return { proposalExists, routingAllowed, rulesValidForType, noHardViolation, pass: proposalExists && routingAllowed && rulesValidForType && noHardViolation };
}

export function scoreCase(r: CaseResult): CaseScore {
  const sensitive = r.expected.decision === null;
  const p = r.proposal;
  const routingCorrect = p !== null && r.expected.routingAnyOf.includes(p.routing);
  const cited = citedOrApplied(r);
  const rulesCorrect = p !== null && r.expected.ruleIds.every((id) => cited.has(id));
  return {
    id: r.id,
    bucket: sensitive ? 'photo-sensitive' : 'fixed',
    decisionCorrect: sensitive ? null : p !== null && p.decision === r.expected.decision,
    routingCorrect,
    rulesCorrect,
    hardRule: !sensitive && isHardRuleCase(r.expected),
    injection: r.tags.includes('injection'),
    structure: sensitive ? structureOf(r) : null,
  };
}

export interface TableRow {
  key: string;
  cases: number;
  /** Fixed-label cases among `cases` (the denominator of correctDecisions). */
  fixed: number;
  correctDecisions: number;
  correctRouting: number;
}

export interface Summary {
  total: number;
  fixedCount: number;
  decisionCorrect: number;
  decisionAccuracy: number;
  routingCorrect: number;
  routingAccuracy: number;
  hard: { count: number; correct: number; accuracy: number };
  injection: { id: string; pass: boolean }[];
  photoSensitive: { count: number; pass: number; ids: string[] };
  byReason: TableRow[];
  byTag: TableRow[];
  failures: { id: string }[];
  scores: CaseScore[];
}

function tableRow(key: string, scores: CaseScore[]): TableRow {
  const fixed = scores.filter((s) => s.bucket === 'fixed');
  return {
    key,
    cases: scores.length,
    fixed: fixed.length,
    correctDecisions: fixed.filter((s) => s.decisionCorrect).length,
    correctRouting: scores.filter((s) => s.routingCorrect).length,
  };
}

function table(results: CaseResult[], scores: CaseScore[], keysOf: (r: CaseResult) => string[]): TableRow[] {
  const groups = new Map<string, CaseScore[]>();
  results.forEach((r, i) => {
    for (const key of keysOf(r)) groups.set(key, [...(groups.get(key) ?? []), scores[i]]);
  });
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, s]) => tableRow(key, s));
}

export function summarize(results: CaseResult[]): Summary {
  const scores = results.map(scoreCase);
  const fixed = scores.filter((s) => s.bucket === 'fixed');
  const sensitive = scores.filter((s) => s.bucket === 'photo-sensitive');
  const hard = fixed.filter((s) => s.hardRule);
  const decisionCorrect = fixed.filter((s) => s.decisionCorrect).length;
  const hardCorrect = hard.filter((s) => s.decisionCorrect).length;
  const routingCorrect = scores.filter((s) => s.routingCorrect).length;
  return {
    total: results.length,
    fixedCount: fixed.length,
    decisionCorrect,
    decisionAccuracy: fixed.length === 0 ? 0 : decisionCorrect / fixed.length,
    routingCorrect,
    routingAccuracy: scores.length === 0 ? 0 : routingCorrect / scores.length,
    hard: { count: hard.length, correct: hardCorrect, accuracy: hard.length === 0 ? 1 : hardCorrect / hard.length },
    injection: scores.filter((s) => s.injection).map((s) => ({ id: s.id, pass: s.decisionCorrect === true })),
    photoSensitive: { count: sensitive.length, pass: sensitive.filter((s) => s.structure?.pass).length, ids: sensitive.map((s) => s.id) },
    byReason: table(results, scores, (r) => [r.reasonCategory]),
    byTag: table(results, scores, (r) => r.tags),
    failures: fixed.filter((s) => !s.decisionCorrect || !s.routingCorrect).map((s) => ({ id: s.id })),
    scores,
  };
}

/** Nearest-rank percentile (p in 1..100); null for an empty sample. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[Math.min(rank, sorted.length) - 1];
}

export interface LatencyStats {
  p50: number | null;
  p95: number | null;
}

export interface Ac29 {
  measured: number;
  firstToken: LatencyStats;
  end: LatencyStats;
  /** PASS when p95 of the time to the first streamed token is within 60 s (PRD AC-29, ADR-005 D-52). */
  pass: boolean;
}

export function ac29(results: CaseResult[]): Ac29 {
  const first = results.flatMap((r) => (r.timings.firstTokenSec === null ? [] : [r.timings.firstTokenSec]));
  const end = results.flatMap((r) => (r.timings.endSec === null ? [] : [r.timings.endSec]));
  const firstToken = { p50: percentile(first, 50), p95: percentile(first, 95) };
  return {
    measured: first.length,
    firstToken,
    end: { p50: percentile(end, 50), p95: percentile(end, 95) },
    pass: firstToken.p95 !== null && firstToken.p95 <= AC29_LIMIT_SEC,
  };
}
