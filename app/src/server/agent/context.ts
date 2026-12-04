// `<case_context>` and `<customer_text>` blocks of the agent system prompt (ADR-001 section 3.8).
import { JUDGMENT_NAMES_PL } from '@/domain/policy';
import type {
  CaseFacts,
  CaseType,
  ImageAnalysis,
  JevJudgment,
  PolicyOutcome,
  ProposalRecord,
  RuleResults,
  StepName,
  StepStatus,
} from '@/domain/types';
import {
  getCase,
  getLatestImageAnalysis,
  getLatestJevRun,
  getLatestPolicyOutcome,
  getLatestRuleEvaluation,
  listProposals,
} from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { stepStates } from '@/server/pipeline/steps';

export interface ContextData {
  caseInfo: {
    caseNumber: string;
    type: CaseType;
    reasonCategory: string;
    businessDate: string;
    form: { orderNumber: string | null; category: string; model: string; purchaseDate: string; description: string };
  };
  facts: CaseFacts;
  rules: RuleResults;
  imageAnalysis: ImageAnalysis | null;
  jev: JevJudgment[] | null;
  policy: PolicyOutcome;
  steps: Record<StepName, StepStatus>;
  proposals: ProposalRecord[];
}

/** Escapes text placed between tags so it cannot open or close a tag. */
export function escapeForTag(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** JSON for a prompt: `<` and `>` become unicode escapes (still valid JSON), so no string can forge a tag. */
function safeJson(value: unknown): string {
  return JSON.stringify(value, null, 1).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function toContextJson(d: ContextData): unknown {
  const { facts, rules, policy } = d;
  return {
    businessDate: d.caseInfo.businessDate,
    caseNumber: d.caseInfo.caseNumber,
    caseType: d.caseInfo.type,
    reasonCategory: d.caseInfo.reasonCategory,
    form: {
      orderNumber: d.caseInfo.form.orderNumber,
      category: d.caseInfo.form.category,
      model: d.caseInfo.form.model,
      purchaseDate: d.caseInfo.form.purchaseDate,
    },
    facts: {
      orderState: facts.orderState,
      orderStatus: facts.orderStatus,
      orderDate: facts.orderDate,
      productName: facts.productName,
      productCategory: facts.productCategory,
      effectivePurchaseDate: facts.effectivePurchaseDate,
    },
    orderWarnings: facts.orderWarnings,
    customerHistory: facts.history,
    rules: {
      items: rules.items.map((i) => ({ ruleId: i.ruleId, status: i.status, code: i.code, value: i.value, labelPl: i.labelPl })),
      knownIssues: rules.knownIssues,
      derived: rules.derived,
    },
    imageAnalysis: d.imageAnalysis ? { kind: d.imageAnalysis.kind, ...d.imageAnalysis.result } : null,
    jev:
      d.jev === null
        ? null
        : d.jev
            .filter((j) => j.asked)
            .map((j) => ({
              key: j.key,
              name: JUDGMENT_NAMES_PL[j.key],
              value: j.value,
              probability: j.probability,
              threshold: j.threshold,
              belowThreshold: j.belowThreshold,
            })),
    policy: {
      decision: policy.decision,
      outcome: policy.outcome,
      hard: policy.hard,
      appliedRuleIds: policy.appliedRuleIds,
      knownIssueId: policy.knownIssueId,
      routing: policy.routing,
      routingReasons: policy.routingReasons.map((r) => r.text),
      usedJudgments: policy.usedJudgments,
      belowThreshold: policy.belowThreshold,
    },
    steps: d.steps,
    proposals: d.proposals.map((p) => ({
      version: p.version,
      decision: p.decision,
      outcome: p.outcome,
      citedRuleIds: p.citedRuleIds,
      knownIssueId: p.knownIssueId,
      routing: p.routing,
      conflict: p.conflict,
      source: p.source,
    })),
  };
}

/** The two blocks appended to the system prompt. The description is only inside `<customer_text>`, escaped. */
export function buildCaseContextBlock(d: ContextData): string {
  return [
    '<case_context>',
    safeJson(toContextJson(d)),
    '</case_context>',
    '<customer_text>',
    escapeForTag(d.caseInfo.form.description),
    '</customer_text>',
  ].join('\n');
}

/** Reads everything from the DB for the current request (latest versions). */
export function loadContextData(db: Db, caseId: number): ContextData {
  const record = getCase(db, caseId);
  const evaluation = getLatestRuleEvaluation(db, caseId);
  const policy = getLatestPolicyOutcome(db, caseId);
  if (!record || !evaluation || !policy) throw new Error(`Zgłoszenie ${caseId} nie ma kompletnego kontekstu`);
  const analysis = getLatestImageAnalysis(db, caseId);
  return {
    caseInfo: {
      caseNumber: record.caseNumber,
      type: record.type,
      reasonCategory: record.reasonCategory,
      businessDate: record.businessDate,
      form: {
        orderNumber: record.orderNumberInput,
        category: record.formCategory,
        model: record.formModel,
        purchaseDate: record.formPurchaseDate,
        description: record.description,
      },
    },
    facts: evaluation.facts,
    rules: evaluation.results,
    imageAnalysis: analysis ? ({ kind: analysis.kind, result: analysis.result } as ImageAnalysis) : null,
    jev: getLatestJevRun(db, caseId)?.judgments ?? null,
    policy: policy.outcome,
    steps: stepStates(db, caseId),
    proposals: listProposals(db, caseId),
  };
}
