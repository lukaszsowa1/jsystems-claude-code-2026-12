// POST /steps/jev: claim -> real Jev call (outside any transaction) -> store run + policy (+ system event on re-runs).
import { randomUUID } from 'node:crypto';
import { issuesForProduct } from '@/domain/known-issues';
import { JUDGMENT_NAMES_PL } from '@/domain/policy';
import type { JevJudgment } from '@/domain/types';
import { getConfig, thresholds } from '@/server/config';
import {
  appendMessages,
  getCaseImage,
  getLatestImageAnalysis,
  getLatestJevRun,
  getLatestRuleEvaluation,
  insertJevRun,
  listMessages,
  withTransaction,
  type JevRunRecord,
  type PolicyOutcomeRecord,
} from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { ApiError } from '@/server/http/errors';
import { jevClient, type JevCaseContext } from '@/server/jev';
import { toStepError } from '@/server/openrouter/errors';
import { refreshPolicy } from './policy-refresh';
import { assertStillOpen, claimStep, markFailed, setStepStatus, stepFailureMessage } from './steps';

export interface JevStepResult {
  step: 'jev';
  status: 'done';
  jevRun: JevRunRecord;
  policyOutcome: PolicyOutcomeRecord;
}

const NOTES_MAX = 2000;

function conversationNotes(db: Db, caseId: number): string {
  const texts = listMessages(db, caseId)
    .filter((m) => m.role === 'user')
    .flatMap((m) => m.parts)
    .flatMap((p) => {
      const part = p as { type?: unknown; text?: unknown };
      return part.type === 'text' && typeof part.text === 'string' ? [part.text] : [];
    });
  return texts.join('\n').slice(-NOTES_MAX);
}

function summarize(judgments: JevJudgment[]): string {
  const parts = judgments
    .filter((j) => j.asked && j.value !== null)
    .map((j) => `${JUDGMENT_NAMES_PL[j.key]}: ${String(j.value)}${j.belowThreshold ? ' (niska pewność)' : ''}`);
  return parts.length > 0 ? parts.join('; ') : 'brak ocen';
}

export async function runJev(db: Db, caseId: number): Promise<JevStepResult> {
  const record = claimStep(db, caseId, 'jev');
  try {
    const evaluation = getLatestRuleEvaluation(db, caseId)!;
    const isRerun = getLatestJevRun(db, caseId) !== null;
    const notes = isRerun ? conversationNotes(db, caseId) : '';
    const ctx: JevCaseContext = {
      caseType: record.type,
      reasonCategory: record.reasonCategory,
      description: record.description,
      imageAnalysis: getLatestImageAnalysis(db, caseId),
      rules: evaluation.results,
      knownIssues: evaluation.facts.productId === null ? [] : issuesForProduct(evaluation.facts.productId),
      history: evaluation.facts.history,
      jpeg: getCaseImage(db, caseId)?.jpeg ?? null,
      ...(notes ? { conversationNotes: notes } : {}),
    };
    const out = await jevClient.run(ctx);
    return withTransaction(db, () => {
      assertStillOpen(db, caseId);
      const version = insertJevRun(db, caseId, {
        modelRequested: out.modelRequested,
        modelSnapshot: out.modelSnapshot,
        requestId: out.requestId,
        state: out.stateForStorage,
        rawAnswers: out.rawAnswers,
        judgments: out.judgments,
        thresholds: thresholds(getConfig()),
        costUsd: out.costUsd,
      });
      setStepStatus(db, caseId, 'jev', 'done');
      const policyOutcome = refreshPolicy(db, caseId);
      if (version > 1) {
        appendMessages(db, caseId, [
          { id: randomUUID(), role: 'system_event', parts: [{ type: 'text', text: `Nowa ocena Jev (v${version}): ${summarize(out.judgments)}` }] },
        ]);
      }
      return { step: 'jev' as const, status: 'done' as const, jevRun: getLatestJevRun(db, caseId)!, policyOutcome };
    });
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const error = toStepError(e);
    markFailed(db, caseId, 'jev', error);
    throw new ApiError(error.httpStatus, error.code, stepFailureMessage('jev', error.code));
  }
}
