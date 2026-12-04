// POST /steps/image_analysis: claim -> real vision call (outside any transaction) -> store + policy in one transaction.
import type { EquipmentCategory } from '@/domain/types';
import {
  getCaseImage,
  getLatestImageAnalysis,
  getLatestRuleEvaluation,
  insertImageAnalysis,
  withTransaction,
  type ImageAnalysisRecord,
  type PolicyOutcomeRecord,
} from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { ApiError } from '@/server/http/errors';
import { analyzeImage } from '@/server/image-analysis';
import { toStepError } from '@/server/openrouter/errors';
import { refreshPolicy } from './policy-refresh';
import { abandonClaim, assertClaimCurrent, assertStillOpen, claimStep, setStepStatus } from './steps';

export interface ImageStepResult {
  step: 'image_analysis';
  status: 'done';
  imageAnalysis: ImageAnalysisRecord;
  policyOutcome: PolicyOutcomeRecord;
}

export async function runImageAnalysis(db: Db, caseId: number): Promise<ImageStepResult> {
  const { record, attempts } = claimStep(db, caseId, 'image_analysis');
  try {
    const image = getCaseImage(db, caseId);
    const facts = getLatestRuleEvaluation(db, caseId)?.facts;
    const result = await analyzeImage({
      kind: record.type,
      jpeg: image!.jpeg,
      caseType: record.type,
      category: record.formCategory as EquipmentCategory,
      model: facts?.productName ?? record.formModel,
      reason: record.reasonCategory,
    });
    return withTransaction(db, () => {
      assertStillOpen(db, caseId);
      assertClaimCurrent(db, caseId, 'image_analysis', attempts);
      insertImageAnalysis(db, caseId, result.analysis, result.modelId);
      setStepStatus(db, caseId, 'image_analysis', 'done');
      const policyOutcome = refreshPolicy(db, caseId);
      return { step: 'image_analysis' as const, status: 'done' as const, imageAnalysis: getLatestImageAnalysis(db, caseId)!, policyOutcome };
    });
  } catch (e) {
    // Closed case or superseded claim: nothing is stored; a still-current claim never stays `running`.
    throw abandonClaim(db, caseId, 'image_analysis', attempts, e instanceof ApiError ? null : toStepError(e));
  }
}
