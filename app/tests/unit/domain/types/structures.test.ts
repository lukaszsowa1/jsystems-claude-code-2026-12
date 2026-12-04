import { describe, expect, it } from 'vitest';
import {
  AgentProposalArgsSchema,
  CaseFactsSchema,
  FinalDecisionInputSchema,
  ImageAnalysisComplaintSchema,
  ImageAnalysisReturnSchema,
  ImageAnalysisSchema,
  JevJudgmentSchema,
  JevRunResultSchema,
  JEV_KEYS,
  PolicyInputSchema,
  PolicyOutcomeSchema,
  ProposalRecordSchema,
  ROUTING_RANK,
  RuleResultsSchema,
  stricterRouting,
  ThresholdsSchema,
  REASON_CATEGORIES,
} from '@/domain/types';

const judgment = (key: (typeof JEV_KEYS)[number]) => ({
  key,
  asked: true,
  value: true,
  probability: 0.9,
  distribution: { true: 0.9, false: 0.1 },
  confidence: 0.9,
  threshold: 0.7,
  belowThreshold: false,
});

const rules = {
  businessDate: '2026-07-01',
  effectivePurchaseDate: '2026-06-17',
  items: [{ ruleId: 'DAYS_SINCE_PURCHASE', status: 'pass', code: 'within', value: 14, labelPl: '14 dni - w terminie zwrotu' }],
  knownIssues: [
    {
      issueId: 'nexon-x15-battery',
      productId: 1,
      cardFile: 'x15.md',
      classification: 'qualifying',
      remedy: 'battery_or_device_replacement',
      dateCondition: { kind: 'purchasedOnOrAfter', date: '2025-10-01' },
      dateConditionMet: true,
      cardQuote: 'Cytat.',
    },
  ],
  derived: {
    orderState: 'verified_completed',
    orderStatus: 'completed',
    daysSincePurchase: 14,
    returnWindow: 'open',
    warranty: 'active',
    transportWindow: 'not_applicable',
    productCard: 'present',
  },
};

const complaintImage = {
  deviceVisible: true,
  deviceMatchesCategory: 'yes',
  damageVisible: true,
  damageTypes: ['crack'],
  damageLocation: 'rog',
  likelyCause: 'drop_or_impact',
  showsReportedProblem: 'yes',
  observations: 'Pekniety rog.',
  assessmentConfidence: 'high',
};
const returnImage = {
  deviceVisible: true,
  deviceMatchesCategory: 'yes',
  signsOfUse: false,
  signsOfUseDetails: 'brak',
  damageVisible: false,
  completeness: 'yes',
  originalPackaging: 'yes',
  resaleCondition: 'yes',
  observations: 'Jak nowy.',
  assessmentConfidence: 'medium',
};

describe('routing', () => {
  it('orders routing strictness', () => {
    expect(stricterRouting('ready', 'human')).toBe('human');
    expect(stricterRouting('human', 'ready')).toBe('human');
    expect(stricterRouting('customer_info', 'ready')).toBe('customer_info');
    expect(stricterRouting('ready', 'ready')).toBe('ready');
    expect(ROUTING_RANK.ready).toBeLessThan(ROUTING_RANK.customer_info);
    expect(ROUTING_RANK.customer_info).toBeLessThan(ROUTING_RANK.human);
  });
  it('lists all reason categories', () => {
    expect(REASON_CATEGORIES).toHaveLength(9);
  });
});

describe('schema round trips', () => {
  it('CaseFacts', () => {
    const facts = {
      orderState: 'verified_completed',
      orderNumberInput: '123',
      orderId: 123,
      orderStatus: 'completed',
      orderDate: '2026-06-17',
      customerId: 1,
      customerName: 'Jan Kowalski',
      productId: 1,
      productName: 'Nexon X15',
      productCategory: 'laptop',
      effectivePurchaseDate: '2026-06-17',
      orderWarnings: [{ field: 'model', formValue: 'A', orderValue: 'B' }],
      history: {
        count: 1,
        last: [{ date: '2026-01-01', productName: 'X', type: 'return', reasonCategory: 'changed mind', decision: 'accept', source: 'historical' }],
      },
    };
    expect(CaseFactsSchema.parse(facts)).toEqual(facts);
  });
  it('RuleResults', () => {
    expect(RuleResultsSchema.parse(rules)).toEqual(rules);
    expect(RuleResultsSchema.safeParse({ ...rules, items: [{ ...rules.items[0], status: 'maybe' }] }).success).toBe(false);
  });
  it('ImageAnalysis', () => {
    expect(ImageAnalysisComplaintSchema.parse(complaintImage)).toEqual(complaintImage);
    expect(ImageAnalysisReturnSchema.parse(returnImage)).toEqual(returnImage);
    const c = { kind: 'complaint', result: complaintImage };
    const r = { kind: 'return', result: returnImage };
    expect(ImageAnalysisSchema.parse(c)).toEqual(c);
    expect(ImageAnalysisSchema.parse(r)).toEqual(r);
    expect(ImageAnalysisSchema.safeParse({ kind: 'return', result: complaintImage }).success).toBe(false);
    expect(ImageAnalysisComplaintSchema.safeParse({ ...complaintImage, observations: 'x'.repeat(601) }).success).toBe(false);
  });
  it('Thresholds and Jev', () => {
    const thresholds = Object.fromEntries(JEV_KEYS.map((k) => [k, 0.7]));
    expect(ThresholdsSchema.parse(thresholds)).toEqual(thresholds);
    expect(ThresholdsSchema.safeParse({ ...thresholds, next_step: 1.5 }).success).toBe(false);
    const j = judgment('known_issue_match');
    expect(JevJudgmentSchema.parse(j)).toEqual(j);
    const run = {
      version: 1,
      modelRequested: 'm',
      modelSnapshot: 'm-2026',
      requestId: 'r1',
      costUsd: null,
      judgments: JEV_KEYS.map(judgment),
    };
    expect(JevRunResultSchema.parse(run)).toEqual(run);
    expect(JevRunResultSchema.safeParse({ ...run, judgments: run.judgments.slice(0, 3) }).success).toBe(false);
  });
  it('Policy input and outcome', () => {
    const thresholds = Object.fromEntries(JEV_KEYS.map((k) => [k, 0.7]));
    const input = {
      caseType: 'return',
      reasonCategory: 'changed mind',
      rules,
      jev: JEV_KEYS.map(judgment),
      imageAnalysis: { kind: 'return', result: returnImage },
      steps: { image_analysis: 'done', jev: 'done', agent: 'pending' },
      thresholds,
    };
    expect(PolicyInputSchema.parse(input)).toEqual(input);
    const outcome = {
      decision: 'accept',
      outcome: 'refund',
      hard: false,
      appliedRuleIds: ['R1'],
      knownIssueId: null,
      routing: 'ready',
      routingReasons: [{ code: 'OK', text: 'W porzadku.' }],
      usedJudgments: ['next_step'],
      belowThreshold: [],
    };
    expect(PolicyOutcomeSchema.parse(outcome)).toEqual(outcome);
  });
  it('Agent proposal and record', () => {
    const args = { decision: 'accept', outcome: 'refund', citedRuleIds: ['R1'], routingRequest: 'ready' };
    expect(AgentProposalArgsSchema.parse(args)).toEqual(args);
    expect(AgentProposalArgsSchema.safeParse({ ...args, citedRuleIds: [] }).success).toBe(false);
    const rec = {
      version: 1,
      decision: 'accept',
      outcome: 'refund',
      citedRuleIds: ['R1'],
      knownIssueId: null,
      routing: 'ready',
      routingReasons: [],
      conflict: null,
      customerInfoNeeded: null,
      source: 'agent',
      messageId: null,
      isRevision: false,
    };
    expect(ProposalRecordSchema.parse(rec)).toEqual(rec);
  });
  it('FinalDecisionInput', () => {
    expect(FinalDecisionInputSchema.parse({ action: 'confirm' })).toEqual({ action: 'confirm' });
    const ok = { action: 'override', decision: 'reject', reason: '  powod dluzszy niz dziesiec ' };
    expect(FinalDecisionInputSchema.parse(ok)).toMatchObject({ reason: 'powod dluzszy niz dziesiec' });
    const bad = FinalDecisionInputSchema.safeParse({ action: 'override', decision: 'reject', reason: ' 123456789 ' });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0].message).toBe('OVERRIDE_REASON_TOO_SHORT');
  });
});
