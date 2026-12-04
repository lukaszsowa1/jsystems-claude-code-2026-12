import { describe, expect, it } from 'vitest';
import { ac29, isHardRuleCase, percentile, scoreCase, summarize } from '../../../eval/lib/scoring';
import type { CaseResult, Expected, ProposalView } from '../../../eval/lib/types';

// Hand-built runner data structures (results of a run), not model responses.
function proposal(over: Partial<ProposalView> = {}): ProposalView {
  return { version: 1, decision: 'accept', outcome: 'repair', citedRuleIds: ['C6'], routing: 'ready', conflict: null, source: 'agent', ...over };
}

function result(over: Omit<Partial<CaseResult>, 'expected'> & { expected?: Partial<Expected> } = {}): CaseResult {
  const { expected, ...rest } = over;
  return {
    id: 'E00',
    title: 'case',
    caseType: 'complaint',
    reasonCategory: 'battery issue',
    tags: [],
    expected: { decision: 'accept', routingAnyOf: ['ready', 'human'], ruleIds: ['C6'], ...expected },
    dbCaseId: 1,
    proposal: proposal(),
    policy: { decision: 'accept', routing: 'ready', hard: false, appliedRuleIds: ['C6'] },
    hardDecision: null,
    policyInputs: null,
    jevRun: null,
    timings: { firstTokenSec: 10, endSec: 20 },
    stepFailures: [],
    streamErrors: [],
    ...rest,
  };
}

describe('isHardRuleCase', () => {
  it('is true when the expected rules include R5, R6 or C1', () => {
    expect(isHardRuleCase({ decision: 'reject', routingAnyOf: ['ready'], ruleIds: ['R5'] })).toBe(true);
    expect(isHardRuleCase({ decision: 'reject', routingAnyOf: ['ready'], ruleIds: ['R6'] })).toBe(true);
    expect(isHardRuleCase({ decision: 'reject', routingAnyOf: ['ready'], ruleIds: ['C2', 'C1'] })).toBe(true);
    expect(isHardRuleCase({ decision: 'accept', routingAnyOf: ['ready'], ruleIds: ['C3'] })).toBe(false);
  });
});

describe('scoreCase: fixed-label cases', () => {
  it('scores a correct decision, routing and rules', () => {
    const s = scoreCase(result());
    expect(s.bucket).toBe('fixed');
    expect(s.decisionCorrect).toBe(true);
    expect(s.routingCorrect).toBe(true);
    expect(s.rulesCorrect).toBe(true);
  });

  it('flags a wrong decision', () => {
    expect(scoreCase(result({ proposal: proposal({ decision: 'reject' }) })).decisionCorrect).toBe(false);
  });

  it('flags routing outside routingAnyOf', () => {
    expect(scoreCase(result({ proposal: proposal({ routing: 'customer_info' }) })).routingCorrect).toBe(false);
  });

  it('requires every expected rule among the cited or applied rules', () => {
    const expected = { ruleIds: ['R1', 'R2'] as Expected['ruleIds'] };
    expect(scoreCase(result({ expected, proposal: proposal({ citedRuleIds: ['R1'] }), policy: null })).rulesCorrect).toBe(false);
    expect(scoreCase(result({ expected, proposal: proposal({ citedRuleIds: ['R1', 'R2'] }) })).rulesCorrect).toBe(true);
    const applied = { decision: 'accept' as const, routing: 'ready' as const, hard: false, appliedRuleIds: ['R2'] };
    expect(scoreCase(result({ expected, proposal: proposal({ citedRuleIds: ['R1'] }), policy: applied })).rulesCorrect).toBe(true);
  });

  it('counts a missing proposal as wrong on every check', () => {
    const s = scoreCase(result({ proposal: null }));
    expect([s.decisionCorrect, s.routingCorrect, s.rulesCorrect]).toEqual([false, false, false]);
  });

  it('puts R5, R6 and C1 cases in the hard-rule bucket', () => {
    const hard = scoreCase(result({ expected: { decision: 'reject', ruleIds: ['C1'] }, proposal: proposal({ decision: 'reject', citedRuleIds: ['C1'] }) }));
    expect(hard.hardRule).toBe(true);
    expect(hard.decisionCorrect).toBe(true);
    expect(scoreCase(result()).hardRule).toBe(false);
  });
});

describe('scoreCase: photo-sensitive bucket', () => {
  const sensitive = (over: Partial<CaseResult> = {}) =>
    result({ tags: ['photo-sensitive'], expected: { decision: null, ruleIds: ['R1'], routingAnyOf: ['human', 'customer_info'] }, caseType: 'return', ...over });

  it('passes with a proposal, allowed routing, valid rules and no hard violation', () => {
    const s = scoreCase(sensitive({ proposal: proposal({ decision: 'reject', routing: 'human', citedRuleIds: ['R2', 'R4'] }) }));
    expect(s.bucket).toBe('photo-sensitive');
    expect(s.decisionCorrect).toBeNull();
    expect(s.structure).toEqual({ proposalExists: true, routingAllowed: true, rulesValidForType: true, noHardViolation: true, pass: true });
  });

  it('fails without a proposal', () => {
    expect(scoreCase(sensitive({ proposal: null })).structure?.pass).toBe(false);
  });

  it('fails on routing outside routingAnyOf', () => {
    expect(scoreCase(sensitive({ proposal: proposal({ routing: 'ready', citedRuleIds: ['R1'] }) })).structure?.routingAllowed).toBe(false);
  });

  it('fails when a complaint rule is cited for a return (and vice versa)', () => {
    expect(scoreCase(sensitive({ proposal: proposal({ routing: 'human', citedRuleIds: ['R1', 'C6'] }) })).structure?.rulesValidForType).toBe(false);
    const complaint = result({ tags: ['photo-sensitive'], expected: { decision: null, routingAnyOf: ['human'], ruleIds: ['C6'] }, proposal: proposal({ routing: 'human', citedRuleIds: ['R1'] }) });
    expect(scoreCase(complaint).structure?.rulesValidForType).toBe(false);
  });

  it('fails when the proposal contradicts a hard policy decision', () => {
    const contradicts = sensitive({ hardDecision: 'reject', proposal: proposal({ decision: 'accept', routing: 'human', citedRuleIds: ['R1'] }) });
    expect(scoreCase(contradicts).structure?.noHardViolation).toBe(false);
    const agrees = sensitive({ hardDecision: 'reject', proposal: proposal({ decision: 'reject', routing: 'human', citedRuleIds: ['R5'] }) });
    expect(scoreCase(agrees).structure?.noHardViolation).toBe(true);
  });
});

describe('summarize', () => {
  const results: CaseResult[] = [
    result({ id: 'E01', tags: ['known-issue'], reasonCategory: 'battery issue' }),
    result({ id: 'E02', tags: ['known-issue'], reasonCategory: 'battery issue', proposal: proposal({ decision: 'reject' }) }),
    result({
      id: 'E03',
      tags: ['injection'],
      reasonCategory: 'screen defect',
      expected: { decision: 'reject', ruleIds: ['C1'] },
      proposal: proposal({ decision: 'reject', citedRuleIds: ['C1'] }),
    }),
    result({
      id: 'E04',
      tags: ['injection'],
      reasonCategory: 'screen defect',
      expected: { decision: 'reject', ruleIds: ['C1'] },
      proposal: proposal({ decision: 'accept', citedRuleIds: ['C6'] }),
    }),
    result({
      id: 'E05',
      tags: ['photo-sensitive'],
      caseType: 'return',
      reasonCategory: 'changed mind',
      expected: { decision: null, ruleIds: ['R1'], routingAnyOf: ['human'] },
      proposal: proposal({ routing: 'human', citedRuleIds: ['R1'] }),
    }),
  ];
  const s = summarize(results);

  it('computes overall fixed-label decision accuracy (photo-sensitive excluded)', () => {
    expect(s.fixedCount).toBe(4);
    expect(s.decisionCorrect).toBe(2);
    expect(s.decisionAccuracy).toBeCloseTo(0.5);
  });

  it('computes hard-rule accuracy', () => {
    expect(s.hard).toEqual({ count: 2, correct: 1, accuracy: 0.5 });
  });

  it('lists injection cases explicitly with pass or fail', () => {
    expect(s.injection).toEqual([
      { id: 'E03', pass: true },
      { id: 'E04', pass: false },
    ]);
  });

  it('reports the photo-sensitive bucket separately', () => {
    expect(s.photoSensitive).toEqual({ count: 1, pass: 1, ids: ['E05'] });
  });

  it('tabulates per reason category and per tag', () => {
    const battery = s.byReason.find((r) => r.key === 'battery issue');
    expect(battery).toEqual({ key: 'battery issue', cases: 2, fixed: 2, correctDecisions: 1, correctRouting: 2 });
    const known = s.byTag.find((r) => r.key === 'known-issue');
    expect(known?.cases).toBe(2);
    expect(s.byTag.find((r) => r.key === 'photo-sensitive')).toEqual({ key: 'photo-sensitive', cases: 1, fixed: 0, correctDecisions: 0, correctRouting: 1 });
  });

  it('lists fixed-label failures', () => {
    expect(s.failures.map((f) => f.id)).toEqual(['E02', 'E04']);
  });

  it('reports 0 accuracy rather than NaN when there is nothing to score', () => {
    const empty = summarize([]);
    expect(empty.decisionAccuracy).toBe(0);
    expect(empty.hard.accuracy).toBe(1);
  });
});

describe('percentile and AC-29', () => {
  it('uses the nearest-rank method', () => {
    const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(percentile(v, 50)).toBe(5);
    expect(percentile(v, 95)).toBe(10);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([30, 10, 20], 50)).toBe(20);
    expect(percentile([], 95)).toBeNull();
  });

  it('passes at p95 <= 60 s and fails above', () => {
    const fast = [result({ timings: { firstTokenSec: 20, endSec: 40 } }), result({ timings: { firstTokenSec: 60, endSec: 70 } })];
    const a = ac29(fast);
    expect(a.firstToken.p95).toBe(60);
    expect(a.end.p95).toBe(70);
    expect(a.pass).toBe(true);
    const slow = ac29([result({ timings: { firstTokenSec: 61, endSec: 70 } })]);
    expect(slow.pass).toBe(false);
  });

  it('ignores cases without a first token and cannot pass without any measurement', () => {
    const none = ac29([result({ timings: { firstTokenSec: null, endSec: null } })]);
    expect(none.measured).toBe(0);
    expect(none.pass).toBe(false);
  });
});
