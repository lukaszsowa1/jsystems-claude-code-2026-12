// Recomputes the policy outcome from the latest stored inputs and appends a new version (ADR-001 section 3.7).
import { decide } from '@/domain/policy';
import { getConfig, thresholds } from '@/server/config';
import {
  getLatestImageAnalysis,
  getLatestJevRun,
  getLatestPolicyOutcome,
  getLatestRuleEvaluation,
  getCase,
  insertPolicyOutcome,
  type PolicyOutcomeRecord,
} from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { stepStates } from './steps';

/** Joins the caller's transaction when there is one. Throws when the case or its rule evaluation is missing. */
export function refreshPolicy(db: Db, caseId: number): PolicyOutcomeRecord {
  const record = getCase(db, caseId);
  const evaluation = getLatestRuleEvaluation(db, caseId);
  if (!record || !evaluation) throw new Error(`Zgłoszenie ${caseId} nie ma oceny reguł`);
  const steps = stepStates(db, caseId);
  // Judgments of an earlier run stay valid for a failed re-run; a skipped or pending jev step has none.
  const jev = getLatestJevRun(db, caseId);
  const outcome = decide({
    caseType: record.type,
    reasonCategory: record.reasonCategory,
    rules: evaluation.results,
    jev: jev ? jev.judgments : null,
    imageAnalysis: getLatestImageAnalysis(db, caseId),
    steps,
    thresholds: thresholds(getConfig()),
  });
  insertPolicyOutcome(db, caseId, { ruleEvaluationId: evaluation.id, jevRunId: jev?.id ?? null, outcome });
  return getLatestPolicyOutcome(db, caseId)!;
}
