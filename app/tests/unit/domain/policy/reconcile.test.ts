import { describe, expect, it } from 'vitest';
import { decide, reconcileProposal } from '@/domain/policy';
import type { AgentProposalArgs } from '@/domain/types';
import { CLOSED_DATE, EXPIRED_DATE, input } from './fixtures';

const META = { version: 2, messageId: 'm1', isRevision: false };
const args = (over: Partial<AgentProposalArgs> = {}): AgentProposalArgs => ({
  decision: 'reject',
  outcome: 'none',
  citedRuleIds: ['R2'],
  routingRequest: 'ready',
  ...over,
});
const hard = () =>
  decide(input({ caseType: 'complaint', reasonCategory: 'battery issue', effectivePurchaseDate: EXPIRED_DATE }, {}));
const soft = () => decide(input({}, { recommended_decision: ['reject'] }));
const codes = (p: { proposal: { routingReasons: { code: string }[] } }) => p.proposal.routingReasons.map((r) => r.code);

describe('reconcileProposal', () => {
  it('null args -> policy fallback, human, NO_AGENT_PROPOSAL', () => {
    const { proposal, droppedRuleIds } = reconcileProposal(null, soft(), { version: 1, messageId: null, isRevision: false });
    expect(proposal).toMatchObject({
      source: 'policy_fallback',
      decision: 'reject',
      routing: 'human',
      messageId: null,
      conflict: null,
      customerInfoNeeded: null,
    });
    expect(proposal.routingReasons.at(-1)).toEqual({ code: 'NO_AGENT_PROPOSAL', text: 'brak jawnej propozycji agenta' });
    expect(proposal.citedRuleIds).toEqual(['R2']);
    expect(droppedRuleIds).toEqual([]);
  });
  it('hard policy vs differing agent decision -> policy decision, conflict, human', () => {
    const r = reconcileProposal(args({ decision: 'accept', outcome: 'repair', citedRuleIds: ['C6'] }), hard(), META);
    expect(r.proposal).toMatchObject({
      decision: 'reject',
      outcome: 'none',
      routing: 'human',
      conflict: 'Agent zaproponował akceptację, reguła nadrzędna odrzucenie',
      source: 'agent',
      version: 2,
      messageId: 'm1',
    });
    expect(codes(r)).toContain('AGENT_CONFLICT');
  });
  it('hard policy agreeing agent keeps ready', () => {
    const r = reconcileProposal(args({ citedRuleIds: ['C1'] }), hard(), META);
    expect(r.proposal).toMatchObject({ decision: 'reject', routing: 'ready', conflict: null, citedRuleIds: ['C1'] });
  });
  it('non-hard policy vs differing agent -> agent decision, generated conflict, human', () => {
    const r = reconcileProposal(args({ decision: 'accept', outcome: 'refund', knownIssueId: 'k' }), soft(), META);
    expect(r.proposal).toMatchObject({
      decision: 'accept',
      outcome: 'refund',
      routing: 'human',
      knownIssueId: 'k',
      conflict: 'Agent zaproponował akceptację, polityka wskazuje odrzucenie',
    });
  });
  it('agent conflict text is used when decision differs', () => {
    const r = reconcileProposal(args({ decision: 'partial_refund', conflict: 'Zdjęcie przeczy opisowi' }), soft(), META);
    expect(r.proposal.conflict).toBe('Zdjęcie przeczy opisowi');
  });
  it('agent conflict text with agreeing decision still forces human', () => {
    const r = reconcileProposal(args({ conflict: 'niespójne dane', customerInfoNeeded: ['zdjęcie'] }), soft(), META);
    expect(r.proposal).toMatchObject({
      decision: 'reject',
      routing: 'human',
      conflict: 'niespójne dane',
      customerInfoNeeded: ['zdjęcie'],
    });
  });
  it('policy decision null -> agent decision, human', () => {
    const p = decide(input({}, null));
    expect(p.decision).toBeNull();
    const r = reconcileProposal(args({ decision: 'accept', outcome: 'refund' }), p, META);
    expect(r.proposal).toMatchObject({ decision: 'accept', routing: 'human', conflict: null });
    expect(r.proposal.knownIssueId).toBeNull();
  });
  it('agreeing agent keeps policy knownIssueId when not stated', () => {
    const p = decide(
      input(
        { caseType: 'complaint', reasonCategory: 'battery issue', productId: 1, effectivePurchaseDate: '2026-01-10' },
        { known_issue_match: [true] },
      ),
    );
    const r = reconcileProposal(
      args({ decision: 'accept', outcome: 'battery_or_device_replacement', citedRuleIds: ['C3'] }),
      p,
      META,
    );
    expect(r.proposal).toMatchObject({ knownIssueId: 'nexon-x15-battery', routing: 'ready' });
  });
  it('agent may escalate but never relax routing', () => {
    const esc = reconcileProposal(args({ routingRequest: 'human' }), soft(), META);
    expect(esc.proposal.routing).toBe('human');
    expect(codes(esc)).toContain('AGENT_REQUESTED_HUMAN');
    const cust = reconcileProposal(args({ routingRequest: 'customer_info' }), soft(), META);
    expect(cust.proposal.routing).toBe('customer_info');
    expect(codes(cust)).toContain('AGENT_REQUESTED_CUSTOMER_INFO');
    const humanPolicy = decide(
      input({ effectivePurchaseDate: CLOSED_DATE, reasonCategory: 'wrong item delivered' }, { recommended_decision: ['reject'] }),
    );
    const relax = reconcileProposal(args({ routingRequest: 'ready' }), humanPolicy, META);
    expect(relax.proposal.routing).toBe('human');
  });
  it('unknown cited rule ids are dropped and reported; empty -> policy applied rules', () => {
    const a = reconcileProposal(args({ citedRuleIds: ['R2', 'X9'] }), soft(), META);
    expect(a.proposal.citedRuleIds).toEqual(['R2']);
    expect(a.droppedRuleIds).toEqual(['X9']);
    const b = reconcileProposal(args({ citedRuleIds: ['ZZ'] }), soft(), META);
    expect(b.proposal.citedRuleIds).toEqual(['R2']);
    expect(b.droppedRuleIds).toEqual(['ZZ']);
  });
  it('does not duplicate reason codes and keeps isRevision', () => {
    const p = decide(input({}, { recommended_decision: ['reject'], next_step: ['send_to_human'] }));
    const r = reconcileProposal(args({ routingRequest: 'human' }), p, { ...META, isRevision: true });
    expect(r.proposal.isRevision).toBe(true);
    expect(new Set(codes(r)).size).toBe(codes(r).length);
  });
});
