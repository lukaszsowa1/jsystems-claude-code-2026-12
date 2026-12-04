import { describe, expect, it } from 'vitest';
import { decide } from '@/domain/policy';
import { CLOSED_DATE, EXPIRED_DATE, complaintImage, input, returnImage, steps, type JevSpec } from './fixtures';

const codes = (o: ReturnType<typeof decide>) => o.routingReasons.map((r) => r.code);
const complaint = (reason: string, productId = 6, date = '2026-06-20') => ({
  caseType: 'complaint' as const,
  reasonCategory: reason as never,
  productId,
  effectivePurchaseDate: date,
});
const ACCEPT: JevSpec = { recommended_decision: ['accept'] };

describe('decide - hard rules', () => {
  it('R6: order not completed -> reject hard even with Jev accept 0.99', () => {
    const o = decide(input({ orderState: 'verified_not_completed', orderStatus: 'cancelled' }, ACCEPT));
    expect(o).toMatchObject({ decision: 'reject', outcome: 'none', hard: true, appliedRuleIds: ['R6'], routing: 'ready' });
    expect(o.usedJudgments).toEqual([]);
    expect(o.routingReasons.map((r) => r.text)).toContain('zamówienie nie zostało zrealizowane (status: cancelled)');
  });
  it('R6 with missing status prints brak', () => {
    const o = decide(input({ orderState: 'verified_not_completed', orderStatus: null }, null));
    expect(o.routingReasons[0]?.text).toBe('zamówienie nie zostało zrealizowane (status: brak)');
  });
  it('R5: return window closed (changed mind) -> reject hard', () => {
    const o = decide(input({ effectivePurchaseDate: CLOSED_DATE }, ACCEPT));
    expect(o).toMatchObject({ decision: 'reject', hard: true, appliedRuleIds: ['R5'], routing: 'ready' });
  });
  it('C1: expired warranty + Jev accept 0.99 -> reject hard, ready', () => {
    const o = decide(input(complaint('battery issue', 6, EXPIRED_DATE), ACCEPT));
    expect(o).toMatchObject({ decision: 'reject', outcome: 'none', hard: true, appliedRuleIds: ['C1'], routing: 'ready' });
  });
  it('C1 + order not provided -> reject and human (ORDER_UNVERIFIED)', () => {
    const o = decide(input({ ...complaint('battery issue', 6, EXPIRED_DATE), orderState: 'not_provided', orderStatus: null }, ACCEPT));
    expect(o).toMatchObject({ decision: 'reject', hard: true, routing: 'human' });
    expect(codes(o)).toContain('ORDER_UNVERIFIED');
    expect(o.routingReasons.find((r) => r.code === 'ORDER_UNVERIFIED')?.text).toBe('zamówienie niezweryfikowane');
  });
  it('order not_found on a hard decision still routes human', () => {
    const o = decide(input({ orderState: 'not_found', orderStatus: null, effectivePurchaseDate: CLOSED_DATE }, null));
    expect(o).toMatchObject({ decision: 'reject', hard: true, routing: 'human' });
  });
  it('image skipped on hard-rule case -> ready', () => {
    const o = decide(
      input(complaint('battery issue', 6, EXPIRED_DATE), null, { steps: steps({ image_analysis: 'skipped', jev: 'skipped' }) }),
    );
    expect(o).toMatchObject({ decision: 'reject', hard: true, routing: 'ready' });
  });
  it('agent skipped -> human even on hard decision', () => {
    const o = decide(input(complaint('battery issue', 6, EXPIRED_DATE), null, { steps: steps({ agent: 'skipped' }) }));
    expect(o.routing).toBe('human');
    expect(codes(o)).toContain('STEP_SKIPPED:agent');
  });
  it('hard decision ignores ask_customer, photo and low confidence', () => {
    const o = decide(
      input(
        complaint('battery issue', 6, EXPIRED_DATE),
        { next_step: ['ask_customer', 0.99], recommended_decision: ['accept', 0.1] },
        { imageAnalysis: complaintImage({ deviceVisible: false }) },
      ),
    );
    expect(o.routing).toBe('ready');
    expect(o.belowThreshold).toEqual([]);
  });
});

describe('decide - returns', () => {
  it('R3: wrong item, window open -> accept refund; ready with Jev, human when Jev skipped', () => {
    const o2 = decide(input({ reasonCategory: 'wrong item delivered' }, {}));
    expect(o2).toMatchObject({ decision: 'accept', outcome: 'refund', hard: false, appliedRuleIds: ['R3'], routing: 'ready' });
    const o = decide(input({ reasonCategory: 'wrong item delivered' }, null, { steps: steps({ jev: 'skipped' }) }));
    expect(o).toMatchObject({ decision: 'accept', routing: 'human' });
  });
  it('R3: wrong item, window closed -> Jev decision, human R3_LATE', () => {
    const o = decide(input({ reasonCategory: 'wrong item delivered', effectivePurchaseDate: CLOSED_DATE }, ACCEPT));
    expect(o).toMatchObject({ decision: 'accept', outcome: 'refund', appliedRuleIds: ['R3'], routing: 'human' });
    expect(codes(o)).toContain('R3_LATE');
    expect(o.usedJudgments).toEqual(['recommended_decision']);
  });
  it('R3: window closed with Jev reject -> reject with outcome none (no refund)', () => {
    const o = decide(
      input({ reasonCategory: 'wrong item delivered', effectivePurchaseDate: CLOSED_DATE }, { recommended_decision: ['reject'] }),
    );
    expect(o).toMatchObject({ decision: 'reject', outcome: 'none', appliedRuleIds: ['R3'], routing: 'human' });
  });
  it('R3: window closed with Jev accept below threshold -> decision null (ADR-001 §3.7)', () => {
    const o = decide(
      input({ reasonCategory: 'wrong item delivered', effectivePurchaseDate: CLOSED_DATE }, { recommended_decision: ['accept', 0.6] }),
    );
    expect(o).toMatchObject({ decision: null, outcome: null, appliedRuleIds: ['R3'], routing: 'human' });
    expect(codes(o)).toEqual(expect.arrayContaining(['R3_LATE', 'NO_DECISION']));
  });
  it('R3: window closed without Jev -> decision null, human', () => {
    const o = decide(input({ reasonCategory: 'wrong item delivered', effectivePurchaseDate: CLOSED_DATE }, null));
    expect(o).toMatchObject({ decision: null, outcome: null, routing: 'human' });
    expect(codes(o)).toEqual(expect.arrayContaining(['R3_LATE', 'NO_DECISION']));
  });
  it('R1/R2: accept with user_caused_damage false -> accept refund, ready', () => {
    const o = decide(input({}, { recommended_decision: ['accept'], user_caused_damage: [false] }));
    expect(o).toMatchObject({ decision: 'accept', outcome: 'refund', appliedRuleIds: ['R1', 'R2'], routing: 'ready' });
    expect(o.usedJudgments).toEqual(['recommended_decision', 'user_caused_damage']);
  });
  it('accept with user_caused_damage true -> no decision, human', () => {
    const o = decide(input({}, { recommended_decision: ['accept'], user_caused_damage: [true] }));
    expect(o).toMatchObject({ decision: null, routing: 'human' });
    expect(codes(o)).toContain('NO_DECISION');
  });
  it('accept with user_caused_damage missing -> no decision', () => {
    expect(decide(input({}, ACCEPT)).decision).toBeNull();
  });
  it('R2: reject -> reject, outcome none, ready', () => {
    const o = decide(input({}, { recommended_decision: ['reject'] }));
    expect(o).toMatchObject({ decision: 'reject', outcome: 'none', hard: false, appliedRuleIds: ['R2'], routing: 'ready' });
  });
  it('R4: partial_refund 0.95 -> partial_refund, human', () => {
    const o = decide(input({}, { recommended_decision: ['partial_refund', 0.95] }));
    expect(o).toMatchObject({ decision: 'partial_refund', outcome: 'refund', appliedRuleIds: ['R4'], routing: 'human' });
    expect(codes(o)).toContain('PARTIAL_REFUND');
  });
  it('threshold 0.79 -> human with LOW_CONFIDENCE; 0.80 -> ready', () => {
    const low = decide(input({}, { recommended_decision: ['reject', 0.79] }));
    expect(low.routing).toBe('human');
    expect(codes(low)).toContain('LOW_CONFIDENCE:recommended_decision');
    expect(low.belowThreshold).toEqual(['recommended_decision']);
    expect(low.routingReasons.find((r) => r.code.startsWith('LOW_CONFIDENCE'))?.text).toBe('niska pewność: Rekomendowana decyzja');
    const ok = decide(input({}, { recommended_decision: ['reject', 0.8] }));
    expect(ok.routing).toBe('ready');
    expect(ok.belowThreshold).toEqual([]);
  });
  it('Jev skipped on non-hard case -> null decision, human', () => {
    const o = decide(input({}, null, { steps: steps({ jev: 'skipped' }) }));
    expect(o).toMatchObject({ decision: null, routing: 'human' });
    expect(codes(o)).toEqual(expect.arrayContaining(['STEP_SKIPPED:jev', 'NO_DECISION']));
  });
  it('image skipped on non-hard case -> human STEP_SKIPPED:image_analysis', () => {
    const o = decide(input({}, { recommended_decision: ['reject'] }, { steps: steps({ image_analysis: 'skipped' }) }));
    expect(o.routing).toBe('human');
    expect(codes(o)).toContain('STEP_SKIPPED:image_analysis');
  });
  it('unknown recommended_decision value -> no decision', () => {
    expect(decide(input({}, { recommended_decision: ['maybe'] })).decision).toBeNull();
  });
});

describe('decide - complaints', () => {
  it('C5: transport damage within window -> accept repair', () => {
    const o = decide(input(complaint('damaged in transport'), {}));
    expect(o).toMatchObject({ decision: 'accept', outcome: 'repair', appliedRuleIds: ['C5'], routing: 'ready', hard: false });
  });
  it('C5: transport damage outside window -> Jev decision, human C5_LATE', () => {
    const o = decide(input(complaint('damaged in transport', 6, CLOSED_DATE), { recommended_decision: ['reject'] }));
    expect(o).toMatchObject({ decision: 'reject', outcome: 'none', appliedRuleIds: ['C5'], routing: 'human' });
    expect(codes(o)).toContain('C5_LATE');
  });
  it('C5: outside window without Jev -> null', () => {
    const o = decide(input(complaint('damaged in transport', 6, CLOSED_DATE), null));
    expect(o.decision).toBeNull();
  });
  it('C2: user damage on P9 Pro -> reject with paid repair offer', () => {
    const o = decide(input(complaint('screen defect', 5), { user_caused_damage: [true] }));
    expect(o).toMatchObject({
      decision: 'reject',
      outcome: 'paid_repair_offer',
      appliedRuleIds: ['C2'],
      knownIssueId: 'pixelon-p9-pro-back-glass',
      routing: 'ready',
    });
  });
  it('C2: user damage on a product without such issue -> outcome none', () => {
    const o = decide(input(complaint('screen defect', 6), { user_caused_damage: [true] }));
    expect(o).toMatchObject({ decision: 'reject', outcome: 'none', knownIssueId: null });
  });
  it('C3: X15 battery, date condition met -> accept battery_or_device_replacement', () => {
    const o = decide(input(complaint('battery issue', 1, '2026-01-10'), { known_issue_match: [true] }));
    expect(o).toMatchObject({
      decision: 'accept',
      outcome: 'battery_or_device_replacement',
      appliedRuleIds: ['C3'],
      knownIssueId: 'nexon-x15-battery',
      routing: 'ready',
    });
    expect(o.usedJudgments).toEqual(['known_issue_match']);
  });
  it('C3 date not met -> continues as C6 with DATE_CONDITION_NOT_MET', () => {
    const o = decide(
      input(complaint('battery issue', 1, '2025-09-30'), { known_issue_match: [true], recommended_decision: ['reject'] }),
    );
    expect(o).toMatchObject({ decision: 'reject', appliedRuleIds: ['C6'], knownIssueId: null });
    expect(codes(o)).toContain('DATE_CONDITION_NOT_MET');
  });
  it('C3 date not met and no recommended decision -> null', () => {
    const o = decide(input(complaint('battery issue', 1, '2025-09-30'), { known_issue_match: [true] }));
    expect(o.decision).toBeNull();
    expect(codes(o)).toContain('DATE_CONDITION_NOT_MET');
  });
  it('C3 SonicWave purchasedOnOrBefore met', () => {
    const o = decide(input(complaint('manufacturing defect', 9, '2024-10-31'), { known_issue_match: [true] }));
    expect(o).toMatchObject({ decision: 'accept', outcome: 'unit_replacement' });
  });
  it('C4: ProBook not qualifying -> reject with firmware_update', () => {
    const o = decide(input(complaint('screen defect', 3), { known_issue_match: [true] }));
    expect(o).toMatchObject({
      decision: 'reject',
      outcome: 'firmware_update',
      appliedRuleIds: ['C4'],
      knownIssueId: 'aurix-probook-14-oled-flicker',
    });
  });
  it('C4: View 27Q within norm -> reject outcome none', () => {
    const o = decide(input(complaint('screen defect', 8), { known_issue_match: [true] }));
    expect(o).toMatchObject({ decision: 'reject', outcome: 'none', appliedRuleIds: ['C4'] });
  });
  it('known_issue_match on a user_damage registry issue -> C2', () => {
    const o = decide(input(complaint('screen defect', 5), { known_issue_match: [true], user_caused_damage: [false] }));
    expect(o).toMatchObject({
      decision: 'reject',
      outcome: 'paid_repair_offer',
      appliedRuleIds: ['C2'],
      knownIssueId: 'pixelon-p9-pro-back-glass',
    });
    const w = decide(input(complaint('screen defect', 10), { known_issue_match: [true] }));
    expect(w).toMatchObject({ decision: 'reject', outcome: 'none', appliedRuleIds: ['C2'] });
  });
  it('C6 catch-all: accept -> repair, reject -> none, partial_refund -> refund + human', () => {
    expect(decide(input(complaint('battery issue'), ACCEPT))).toMatchObject({
      decision: 'accept',
      outcome: 'repair',
      appliedRuleIds: ['C6'],
      routing: 'ready',
    });
    expect(decide(input(complaint('battery issue'), { recommended_decision: ['reject'] }))).toMatchObject({
      decision: 'reject',
      outcome: 'none',
    });
    expect(decide(input(complaint('battery issue'), { recommended_decision: ['partial_refund'] }))).toMatchObject({
      outcome: 'refund',
      routing: 'human',
    });
  });
  it('known_issue_match true but only informational issues -> C6', () => {
    const o = decide(input(complaint('battery issue', 2), { known_issue_match: [true], recommended_decision: ['accept'] }));
    expect(o.appliedRuleIds).toEqual(['C6']);
  });
  it('known_issue_match false on X15 -> C6', () => {
    const o = decide(
      input(complaint('battery issue', 1, '2026-01-10'), { known_issue_match: [false], recommended_decision: ['accept'] }),
    );
    expect(o.appliedRuleIds).toEqual(['C6']);
  });
  it('known_issue_match below threshold -> human LOW_CONFIDENCE', () => {
    const o = decide(input(complaint('battery issue', 1, '2026-01-10'), { known_issue_match: [true, 0.5] }));
    expect(o.decision).toBe('accept');
    expect(o.routing).toBe('human');
    expect(o.belowThreshold).toEqual(['known_issue_match']);
    expect(codes(o)).toContain('LOW_CONFIDENCE:known_issue_match');
  });
  it('Jev null complaint without hard rule -> null decision', () => {
    const o = decide(input(complaint('battery issue'), null));
    expect(o).toMatchObject({ decision: null, routing: 'human' });
  });
});

describe('decide - routing signals', () => {
  it('send_to_human at probability 0.3 -> human', () => {
    const o = decide(input({}, { recommended_decision: ['reject'], next_step: ['send_to_human', 0.3] }));
    expect(o.routing).toBe('human');
    expect(codes(o)).toContain('JEV_SEND_TO_HUMAN');
  });
  it('ask_customer above threshold -> customer_info', () => {
    const o = decide(input({}, { recommended_decision: ['reject'], next_step: ['ask_customer', 0.9] }));
    expect(o.routing).toBe('customer_info');
    expect(codes(o)).toContain('ASK_CUSTOMER');
  });
  it('ask_customer below threshold -> no customer_info', () => {
    const o = decide(input({}, { recommended_decision: ['reject'], next_step: ['ask_customer', 0.5] }));
    expect(o.routing).toBe('ready');
  });
  it('decide_automatically next_step has no effect', () => {
    expect(decide(input({}, { recommended_decision: ['reject'], next_step: ['decide_automatically'] })).routing).toBe('ready');
  });
  it('strictest wins: ask_customer plus low confidence -> human', () => {
    const o = decide(input({}, { recommended_decision: ['reject', 0.5], next_step: ['ask_customer', 0.9] }));
    expect(o.routing).toBe('human');
  });
  it('complaint photo with showsReportedProblem not_visible -> customer_info', () => {
    const o = decide(
      input(complaint('battery issue'), ACCEPT, { imageAnalysis: complaintImage({ showsReportedProblem: 'not_visible' }) }),
    );
    expect(o.routing).toBe('customer_info');
    expect(o.routingReasons.find((r) => r.code === 'PHOTO_NEEDS_DEFECT')?.text).toBe('potrzebne zdjęcie pokazujące usterkę');
  });
  it('complaint photo with device not visible -> customer_info', () => {
    const o = decide(input(complaint('battery issue'), ACCEPT, { imageAnalysis: complaintImage({ deviceVisible: false }) }));
    expect(o.routing).toBe('customer_info');
  });
  it('visible complaint photo and return photo do not trigger customer_info', () => {
    expect(decide(input(complaint('battery issue'), ACCEPT, { imageAnalysis: complaintImage() })).routing).toBe('ready');
    expect(decide(input({}, { recommended_decision: ['reject'] }, { imageAnalysis: returnImage() })).routing).toBe('ready');
  });
  it('is deterministic and does not mutate input', () => {
    const i = input(complaint('battery issue', 1, '2026-01-10'), { known_issue_match: [true] });
    const snap = JSON.stringify(i);
    expect(decide(i)).toEqual(decide(i));
    expect(JSON.stringify(i)).toBe(snap);
  });
});
