// Client-side shape of GET /api/cases/{id} (CaseViewModel, ADR-003 section 4).
// Types only: components never import server code, so the record types are mirrored here (see tests/fixtures/api/case-*.json).
import type {
  CaseFacts,
  CaseType,
  Decision,
  ImageAnalysis,
  JevJudgment,
  PolicyOutcome,
  ProposalRecord,
  RuleResults,
  StepName,
  StepStatus,
} from '@/domain/types';

export interface StepView {
  step: StepName;
  status: StepStatus;
  attempts: number;
  error?: { code: string; message: string };
}

export interface StepFailure {
  code: string;
  message: string;
}

export interface RuleEvaluationView {
  id: number;
  version: number;
  facts: CaseFacts;
  results: RuleResults;
  trigger: 'created' | 'facts_changed';
  createdAt: string;
}

export interface JevRunView {
  id: number;
  version: number;
  modelSnapshot: string;
  judgments: JevJudgment[];
  createdAt: string;
}

export type ProposalView = ProposalRecord & { id: number; createdAt: string };

export interface StoredMessageView {
  id: string;
  seq: number;
  role: 'user' | 'assistant' | 'system_event';
  parts: unknown[];
  createdAt: string;
}

export interface FinalDecisionView {
  decision: Decision;
  source: 'ai' | 'human';
  overrideReason: string | null;
  decidedAt: string;
}

export interface CaseViewData {
  case: {
    id: number;
    caseNumber: string;
    status: 'open' | 'closed';
    type: CaseType;
    reasonCategory: string;
    businessDate: string;
    effectivePurchaseDate: string;
    form: { orderNumber: string | null; category: string; model: string; purchaseDate: string; description: string };
    facts: CaseFacts;
  };
  steps: StepView[];
  ruleResults: { latest: RuleEvaluationView; versions: RuleEvaluationView[] };
  imageAnalysis: (ImageAnalysis & { id: number; createdAt: string }) | null;
  jevRuns: JevRunView[];
  policyOutcome: { id: number; version: number; outcome: PolicyOutcome } | null;
  proposals: ProposalView[];
  messages: StoredMessageView[];
  finalDecision: FinalDecisionView | null;
}

/** Display state of one AI step after merging the stored state with what this browser tab is doing. */
export interface StepRow {
  status: StepStatus;
  error?: StepFailure;
}
export type StepRows = Record<StepName, StepRow>;

export function stepStatus(steps: StepView[], step: StepName): StepStatus {
  return steps.find((s) => s.step === step)?.status ?? 'pending';
}

/** Reads `{ error: { code, message, fields? } }` (ADR-000 section 6) from a failed response. */
export async function readApiError(res: Response): Promise<StepFailure & { fields?: Record<string, string> }> {
  try {
    const body = (await res.json()) as { error?: { code?: string; message?: string; fields?: Record<string, string> } };
    return { code: body.error?.code ?? `HTTP_${res.status}`, message: body.error?.message ?? '', fields: body.error?.fields };
  } catch {
    return { code: `HTTP_${res.status}`, message: '' };
  }
}
