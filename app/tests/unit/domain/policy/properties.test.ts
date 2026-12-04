import { describe, expect, it } from 'vitest';
import { decide, reconcileProposal } from '@/domain/policy';
import { DECISIONS, OUTCOMES, ROUTINGS, ROUTING_RANK, type AgentProposalArgs, type PolicyInput } from '@/domain/types';
import { CLOSED_DATE, EXPIRED_DATE, OPEN_DATE, complaintImage, input, steps, type JevSpec } from './fixtures';

type Facts = Parameters<typeof input>[0];

function* cases(): Generator<{ f: Facts; label: string }> {
  const dates = [OPEN_DATE, CLOSED_DATE, EXPIRED_DATE, '2026-01-10', '2025-09-30', '2024-10-31', '2024-11-01'];
  const orders = [
    { orderState: 'verified_completed', orderStatus: 'completed' },
    { orderState: 'verified_not_completed', orderStatus: 'cancelled' },
    { orderState: 'not_found', orderStatus: null },
    { orderState: 'not_provided', orderStatus: null },
  ] as const;
  const products = [1, 3, 5, 6, 8, 9, 10, 2];
  const returnReasons = ['changed mind', 'wrong item delivered'] as const;
  const complaintReasons = ['battery issue', 'damaged in transport', 'screen defect'] as const;
  for (const o of orders)
    for (const d of dates)
      for (const p of products) {
        for (const r of returnReasons)
          yield {
            f: { ...o, effectivePurchaseDate: d, productId: p, caseType: 'return', reasonCategory: r },
            label: `ret/${r}/${o.orderState}/${d}/${p}`,
          };
        for (const r of complaintReasons)
          yield {
            f: { ...o, effectivePurchaseDate: d, productId: p, caseType: 'complaint', reasonCategory: r },
            label: `cmp/${r}/${o.orderState}/${d}/${p}`,
          };
      }
}

const PROBS = [0.5, 0.79, 0.8, 0.99];
const DEC_VALUES = ['accept', 'reject', 'partial_refund'];
const NEXT = ['decide_automatically', 'send_to_human', 'ask_customer'];

// deterministic LCG
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;

function jevSample(r: () => number): JevSpec {
  const spec: JevSpec = {};
  if (r() < 0.9) spec.recommended_decision = [pick(r, DEC_VALUES), pick(r, PROBS)];
  if (r() < 0.7) spec.user_caused_damage = [r() < 0.5, pick(r, PROBS)];
  if (r() < 0.7) spec.known_issue_match = [r() < 0.7, pick(r, PROBS)];
  if (r() < 0.6) spec.next_step = [pick(r, NEXT), pick(r, PROBS)];
  return spec;
}

function build(): { pi: PolicyInput; label: string }[] {
  const r = rng(20260701);
  const out: { pi: PolicyInput; label: string }[] = [];
  const stepSets = [steps(), steps({ image_analysis: 'skipped' }), steps({ jev: 'skipped' }), steps({ agent: 'skipped' })];
  for (const c of cases()) {
    for (let k = 0; k < 2; k++) {
      const noJev = r() < 0.1;
      const ss = pick(r, stepSets);
      const img = r() < 0.3 ? complaintImage({ showsReportedProblem: pick(r, ['yes', 'not_visible'] as const) }) : null;
      out.push({ pi: input(c.f, noJev ? null : jevSample(r), { steps: ss, imageAnalysis: img }), label: c.label });
    }
  }
  return out;
}

function agentSample(r: () => number): AgentProposalArgs {
  return {
    decision: pick(r, DECISIONS),
    outcome: pick(r, OUTCOMES),
    citedRuleIds: [pick(r, ['R1', 'C3', 'ZZ'])],
    routingRequest: pick(r, ROUTINGS),
    ...(r() < 0.3 ? { conflict: 'konflikt' } : {}),
  };
}

describe('policy properties (TAC-001-05/06)', () => {
  const all = build();
  const meta = { version: 1, messageId: null, isRevision: false };
  it('enumerates at least 2000 combinations', () => {
    expect(all.length).toBeGreaterThanOrEqual(2000);
  });
  it('decide is deterministic', () => {
    for (const { pi } of all) expect(decide(pi)).toEqual(decide(structuredClone(pi)));
  });
  it('hard decisions are never replaced by reconciliation; routing never less strict than policy', () => {
    const r = rng(7);
    let hardCount = 0;
    for (const { pi, label } of all) {
      const policy = decide(pi);
      if (policy.hard) hardCount++;
      for (const dec of DECISIONS) {
        const a = { ...agentSample(r), decision: dec };
        const { proposal } = reconcileProposal(a, policy, meta);
        if (policy.hard) {
          expect(proposal.decision, label).toBe(policy.decision);
          if (dec !== policy.decision) {
            expect(proposal.conflict, label).not.toBeNull();
            expect(proposal.routing, label).toBe('human');
          }
        }
        expect(ROUTING_RANK[proposal.routing], label).toBeGreaterThanOrEqual(ROUTING_RANK[policy.routing]);
        expect(ROUTING_RANK[proposal.routing], label).toBeGreaterThanOrEqual(ROUTING_RANK[a.routingRequest]);
      }
      const fb = reconcileProposal(null, policy, meta).proposal;
      expect(fb.routing).toBe('human');
      expect(fb.decision).toBe(policy.decision);
    }
    expect(hardCount).toBeGreaterThan(100);
  });
  it('policy invariants: hard decisions carry no low-confidence; null decision is human; R6 always rejects', () => {
    for (const { pi, label } of all) {
      const p = decide(pi);
      if (p.hard) expect(p.belowThreshold, label).toEqual([]);
      if (p.decision === null) expect(p.routing, label).toBe('human');
      if (pi.rules.derived.orderState === 'verified_not_completed') expect(p.decision, label).toBe('reject');
    }
  });
});
