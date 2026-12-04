// Case view model for GET /api/cases/{id} (ADR-003 section 4).
import type { CaseFacts, StepName, StepStatus } from '@/domain/types';
import { t } from '@/lib/messages-pl';
import { getConfig } from '@/server/config';
import type { Db } from '@/server/db/repositories/shared';
import {
  getCase,
  getFinalDecision,
  getLatestImageAnalysis,
  getLatestPolicyOutcome,
  getLatestRuleEvaluation,
  getSteps,
  listJevRuns,
  listMessages,
  listProposals,
  listRuleEvaluations,
  setStep,
  type CaseRecord,
  type ImageAnalysisRecord,
  type JevRunRecord,
  type PolicyOutcomeRecord,
  type RuleEvaluationRecord,
  type StoredFinalDecision,
  type StoredMessage,
  type StoredProposal,
} from '@/server/db';

export interface StepView {
  step: StepName;
  status: StepStatus;
  attempts: number;
  error?: { code: string; message: string };
}

export interface CaseViewModel {
  case: CaseRecord & {
    form: { orderNumber: string | null; category: string; model: string; purchaseDate: string; description: string };
    facts: CaseFacts;
  };
  steps: StepView[];
  ruleResults: { latest: RuleEvaluationRecord; versions: RuleEvaluationRecord[] };
  imageAnalysis: ImageAnalysisRecord | null;
  jevRuns: JevRunRecord[];
  policyOutcome: PolicyOutcomeRecord | null;
  proposals: StoredProposal[];
  messages: StoredMessage[];
  finalDecision: StoredFinalDecision | null;
}

const TIMEOUT_CODE = 'UPSTREAM_TIMEOUT';
const STALE_MARGIN_MS = 30_000;

/** The image step retries once inside its claim, so a live step can run for 2 x the step timeout. */
export const staleLimitMs = (timeoutMs: number): number => 2 * timeoutMs + STALE_MARGIN_MS;

/**
 * A step stuck in `running` for longer than STEP_TIMEOUT_MS (server restart, lost request) is
 * reported as failed and persisted as such, so Retry and Skip work. Closed cases stay untouched (AC-43).
 */
function loadSteps(db: Db, record: CaseRecord, timeoutMs: number, now: number): StepView[] {
  return getSteps(db, record.id).map((s) => {
    const stale = s.status === 'running' && now - Date.parse(s.updatedAt) > staleLimitMs(timeoutMs);
    if (stale) {
      const message = t.STEP_FAILED(t.STEP_LABELS[s.step]);
      if (record.status === 'open') setStep(db, record.id, s.step, { status: 'failed', errorCode: TIMEOUT_CODE, errorMessage: message });
      return { step: s.step, status: 'failed', attempts: s.attempts, error: { code: TIMEOUT_CODE, message } };
    }
    const error = s.status === 'failed' && s.lastErrorCode ? { code: s.lastErrorCode, message: s.lastErrorMessage ?? '' } : undefined;
    return { step: s.step, status: s.status, attempts: s.attempts, ...(error ? { error } : {}) };
  });
}

export function getCaseViewModel(db: Db, id: number, timeoutMs: number = getConfig().stepTimeoutMs, now: number = Date.now()): CaseViewModel | null {
  const record = getCase(db, id);
  if (!record) return null;
  const latest = getLatestRuleEvaluation(db, id);
  if (!latest) return null; // a case always has evaluation v1 (created in the same transaction)
  return {
    case: {
      ...record,
      form: {
        orderNumber: record.orderNumberInput,
        category: record.formCategory,
        model: record.formModel,
        purchaseDate: record.formPurchaseDate,
        description: record.description,
      },
      facts: latest.facts,
    },
    steps: loadSteps(db, record, timeoutMs, now),
    ruleResults: { latest, versions: listRuleEvaluations(db, id) },
    imageAnalysis: getLatestImageAnalysis(db, id),
    jevRuns: listJevRuns(db, id),
    policyOutcome: getLatestPolicyOutcome(db, id),
    proposals: listProposals(db, id),
    messages: listMessages(db, id),
    finalDecision: getFinalDecision(db, id),
  };
}
