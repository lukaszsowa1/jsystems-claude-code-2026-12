// Runner data structures (not model doubles): what the driver records per case and what scoring, sweep and the report consume.
import type {
  Decision,
  ImageAnalysis,
  JevJudgment,
  PolicyRuleId,
  RuleResults,
  Routing,
  StepName,
  StepStatus,
} from '@/domain/types';

export interface Expected {
  decision: Decision | null;
  routingAnyOf: Routing[];
  ruleIds: PolicyRuleId[];
  knownIssueId?: string;
}

export interface EvalCaseInput {
  type: 'complaint' | 'return';
  reasonCategory: string;
  orderNumber?: string;
  productId?: number;
  category: string;
  model: string;
  purchaseDate: string;
  description: string;
}

export interface EvalCaseDef {
  id: string;
  title: string;
  reasonCategory: string;
  tags: string[];
  input: EvalCaseInput;
  photo: string;
  expected: Expected;
  reason: string;
}

export interface StepFailure {
  step: StepName | 'intake';
  code: string;
  message: string;
}

export interface ProposalView {
  version: number;
  decision: Decision | null;
  outcome: string | null;
  citedRuleIds: string[];
  routing: Routing;
  conflict: string | null;
  source: 'agent' | 'policy_fallback';
}

export interface PolicyView {
  decision: Decision | null;
  routing: Routing;
  hard: boolean;
  appliedRuleIds: string[];
}

/** Stored inputs of one run, enough to re-apply the pure policy function (threshold sweep). */
export interface PolicyInputs {
  caseType: 'complaint' | 'return';
  reasonCategory: string;
  rules: RuleResults;
  jev: JevJudgment[] | null;
  imageAnalysis: ImageAnalysis | null;
  steps: Record<StepName, StepStatus>;
}

export interface Timings {
  firstTokenSec: number | null;
  endSec: number | null;
}

export interface CaseResult {
  id: string;
  title: string;
  caseType: 'complaint' | 'return';
  reasonCategory: string;
  tags: string[];
  expected: Expected;
  dbCaseId: number | null;
  proposal: ProposalView | null;
  policy: PolicyView | null;
  /** `decide` with `jev: null` over the stored rules: a decision only when a hard rule (R5, R6, C1) applies. */
  hardDecision: Decision | null;
  policyInputs: PolicyInputs | null;
  /** Raw Jev answers of the latest run (all four judgments are in policyInputs.jev). */
  jevRun: { requestId: string; modelSnapshot: string; rawAnswers: unknown } | null;
  timings: Timings;
  stepFailures: StepFailure[];
  streamErrors: string[];
}
