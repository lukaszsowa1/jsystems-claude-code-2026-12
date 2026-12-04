import {
  stricterRouting,
  type Decision,
  type JevJudgment,
  type JevKey,
  type KnownIssueResult,
  type Outcome,
  type PolicyInput,
  type PolicyOutcome,
  type PolicyRuleId,
  type Remedy,
  type Routing,
  type RoutingReason,
} from '../types';
import { notCompletedReason, reason } from './reasons';

type Step = {
  decision: Decision | null;
  outcome: Outcome | null;
  hard: boolean;
  rules: PolicyRuleId[];
  issue: string | null;
};

const REMEDY_OUTCOME: Record<Remedy, Outcome> = {
  battery_or_device_replacement: 'battery_or_device_replacement',
  unit_replacement: 'unit_replacement',
  firmware_update: 'firmware_update',
  paid_repair_offer: 'paid_repair_offer',
  within_norm: 'none',
  none: 'none',
};
const DECISION_OUTCOME: Record<Decision, Outcome> = { accept: 'repair', reject: 'none', partial_refund: 'refund' };
const DECISION_VALUES: readonly unknown[] = ['accept', 'reject', 'partial_refund'];

export function decide(input: PolicyInput): PolicyOutcome {
  const { rules, steps } = input;
  const d = rules.derived;
  const byKey = new Map<JevKey, JevJudgment>((input.jev ?? []).map((j) => [j.key, j]));
  const used: JevKey[] = [];
  const below: JevKey[] = [];
  const reasons: RoutingReason[] = [];
  let routing: Routing = 'ready';

  const addReason = (code: string) => {
    reasons.push(reason(code)); // each code is raised at most once per evaluation
  };
  const escalate = (to: Routing, code: string) => {
    routing = stricterRouting(routing, to);
    addReason(code);
  };
  /** Returns the usable judgment value (asked and non-null) and records its use. */
  const read = (key: JevKey): boolean | string | null => {
    const j = byKey.get(key);
    if (!j || !j.asked || j.value === null) return null;
    used.push(key); // every judgment is read at most once per evaluation
    if (j.belowThreshold) below.push(key);
    return j.value;
  };
  const jevDecision = (): Decision | null => {
    const v = read('recommended_decision');
    return DECISION_VALUES.includes(v) ? (v as Decision) : null;
  };
  const fromJev = (rule: PolicyRuleId): Step => {
    const dec = jevDecision();
    return { decision: dec, outcome: dec && DECISION_OUTCOME[dec], hard: false, rules: [rule], issue: null };
  };
  const hardReject = (rule: PolicyRuleId): Step => ({
    decision: 'reject',
    outcome: 'none',
    hard: true,
    rules: [rule],
    issue: null,
  });

  const complaintStep = (): Step => {
    if (d.warranty === 'expired') return hardReject('C1');
    if (input.reasonCategory === 'damaged in transport') {
      if (d.transportWindow === 'within') {
        return { decision: 'accept', outcome: 'repair', hard: false, rules: ['C5'], issue: null };
      }
      escalate('human', 'C5_LATE');
      return fromJev('C5');
    }
    const issues: KnownIssueResult[] = rules.knownIssues;
    if (read('user_caused_damage') === true) {
      const paid = issues.find((i) => i.classification === 'user_damage' && i.remedy === 'paid_repair_offer');
      return {
        decision: 'reject',
        outcome: paid ? 'paid_repair_offer' : 'none',
        hard: false,
        rules: ['C2'],
        issue: paid ? paid.issueId : null,
      };
    }
    const issue = issues.find((i) => i.classification !== 'informational');
    if (issue && read('known_issue_match') === true) {
      const done = (dec: Decision, rule: PolicyRuleId): Step => ({
        decision: dec,
        outcome: REMEDY_OUTCOME[issue.remedy],
        hard: false,
        rules: [rule],
        issue: issue.issueId,
      });
      if (issue.classification === 'user_damage') return done('reject', 'C2');
      if (issue.classification === 'not_qualifying') return done('reject', 'C4');
      if (issue.dateConditionMet !== false) return done('accept', 'C3');
      addReason('DATE_CONDITION_NOT_MET');
    }
    return fromJev('C6');
  };

  const returnStep = (): Step => {
    if (input.reasonCategory === 'wrong item delivered') {
      if (d.returnWindow === 'open') {
        return { decision: 'accept', outcome: 'refund', hard: false, rules: ['R3'], issue: null };
      }
      escalate('human', 'R3_LATE');
      const s = fromJev('R3');
      // ADR-001 §3.7: after the window the decision comes from Jev only above its threshold.
      if (s.decision === null || below.includes('recommended_decision')) return { ...s, decision: null, outcome: null };
      return { ...s, outcome: s.decision === 'reject' ? 'none' : 'refund' };
    }
    if (d.returnWindow === 'closed') return hardReject('R5');
    const dec = jevDecision();
    if (dec === 'partial_refund') return { decision: dec, outcome: 'refund', hard: false, rules: ['R4'], issue: null };
    if (dec === 'reject') return { decision: dec, outcome: 'none', hard: false, rules: ['R2'], issue: null };
    if (dec === 'accept' && read('user_caused_damage') === false) {
      return { decision: dec, outcome: 'refund', hard: false, rules: ['R1', 'R2'], issue: null };
    }
    return { decision: null, outcome: null, hard: false, rules: [], issue: null };
  };

  const notCompleted = d.orderState === 'verified_not_completed';
  const step: Step = notCompleted ? hardReject('R6') : input.caseType === 'return' ? returnStep() : complaintStep();
  if (notCompleted) reasons.push(notCompletedReason(d.orderStatus));

  const { hard, decision } = step;

  if (hard) {
    used.length = 0;
    below.length = 0;
  } else {
    for (const k of below) escalate('human', `LOW_CONFIDENCE:${k}`);
    if (steps.image_analysis === 'skipped') escalate('human', 'STEP_SKIPPED:image_analysis');
    if (steps.jev === 'skipped') escalate('human', 'STEP_SKIPPED:jev');
  }
  if (steps.agent === 'skipped') escalate('human', 'STEP_SKIPPED:agent');
  if (d.orderState === 'not_found' || d.orderState === 'not_provided') escalate('human', 'ORDER_UNVERIFIED');
  if (decision === 'partial_refund') escalate('human', 'PARTIAL_REFUND');

  if (!hard) {
    const next = byKey.get('next_step');
    const usable = next !== undefined && next.asked && next.value !== null;
    if (usable && next.value === 'send_to_human') {
      escalate('human', 'JEV_SEND_TO_HUMAN');
    } else if (usable && next.value === 'ask_customer' && !next.belowThreshold) {
      used.push('next_step');
      escalate('customer_info', 'ASK_CUSTOMER');
    }
    const img = input.imageAnalysis;
    if (
      input.caseType === 'complaint' &&
      img?.kind === 'complaint' &&
      (!img.result.deviceVisible || img.result.showsReportedProblem === 'not_visible')
    ) {
      escalate('customer_info', 'PHOTO_NEEDS_DEFECT');
    }
  }
  if (decision === null) escalate('human', 'NO_DECISION');

  return {
    decision,
    outcome: step.outcome,
    hard,
    appliedRuleIds: step.rules,
    knownIssueId: step.issue,
    routing,
    routingReasons: reasons,
    usedJudgments: used,
    belowThreshold: below,
  };
}
