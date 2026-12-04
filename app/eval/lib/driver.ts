// Runs one eval case through the REAL server pipeline in process (intake -> image -> Jev -> agent initial proposal).
// A failed step is recorded and then skipped, exactly like a support agent pressing "Kontynuuj bez tego kroku".
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { decide } from '@/domain/policy';
import type { StepName } from '@/domain/types';
import { thresholds, type Config } from '@/server/config';
import {
  getLatestImageAnalysis,
  getLatestJevRun,
  getLatestPolicyOutcome,
  getLatestProposal,
  getLatestRuleEvaluation,
  getCase,
  setStep,
  withTransaction,
} from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { handleChat } from '@/server/agent';
import { createCaseFromForm } from '@/server/pipeline/create-case';
import { refreshPolicy } from '@/server/pipeline/policy-refresh';
import { runImageAnalysis } from '@/server/pipeline/run-image-analysis';
import { runJev } from '@/server/pipeline/run-jev';
import { stepStates } from '@/server/pipeline/steps';
import { readChatResponse } from '../../tests/helpers/ui-stream';
import { IMAGES_DIR } from './cases';
import type { CaseResult, EvalCaseDef, StepFailure } from './types';

const TYPES: Record<string, string> = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

function errorInfo(e: unknown): { code: string; message: string } {
  const err = e as { code?: unknown; message?: unknown };
  return { code: typeof err.code === 'string' ? err.code : 'ERROR', message: typeof err.message === 'string' ? err.message : String(e) };
}

export function buildForm(c: EvalCaseDef, imagesDir: string = IMAGES_DIR): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(c.input)) if (value !== undefined) form.set(key, String(value));
  const bytes = readFileSync(join(imagesDir, c.photo));
  form.set('photo', new File([new Uint8Array(bytes)], c.photo, { type: TYPES[extname(c.photo).toLowerCase()] ?? 'application/octet-stream' }));
  return form;
}

/** Same effect as POST /steps/{step}/skip. */
function skipStep(db: Db, caseId: number, step: StepName): void {
  withTransaction(db, () => {
    setStep(db, caseId, step, { status: 'skipped' });
    refreshPolicy(db, caseId);
  });
}

const sec = (ms: number): number => Math.round(ms) / 1000;

export async function runCase(db: Db, c: EvalCaseDef, config: Config): Promise<CaseResult> {
  const failures: StepFailure[] = [];
  const base = { id: c.id, title: c.title, caseType: c.input.type, reasonCategory: c.reasonCategory, tags: c.tags, expected: c.expected };
  const t0 = Date.now();

  let caseId: number;
  try {
    caseId = (await createCaseFromForm(db, buildForm(c), config)).caseId;
  } catch (e) {
    failures.push({ step: 'intake', ...errorInfo(e) });
    return {
      ...base, dbCaseId: null, proposal: null, policy: null, hardDecision: null, policyInputs: null, jevRun: null,
      timings: { firstTokenSec: null, endSec: null }, stepFailures: failures, streamErrors: [],
    };
  }

  const guarded = async (step: StepName, fn: () => Promise<unknown>): Promise<boolean> => {
    try {
      await fn();
      return true;
    } catch (e) {
      failures.push({ step, ...errorInfo(e) });
      skipStep(db, caseId, step);
      return false;
    }
  };

  await guarded('image_analysis', () => runImageAnalysis(db, caseId));
  await guarded('jev', () => runJev(db, caseId));

  let firstTokenSec: number | null = null;
  let endSec: number | null = null;
  let streamErrors: string[] = [];
  await guarded('agent', async () => {
    const response = handleChat(db, caseId, { trigger: 'initial-proposal' });
    const read = await readChatResponse(response, t0);
    firstTokenSec = read.firstTokenMs === null ? null : sec(read.firstTokenMs);
    endSec = sec(read.totalMs);
    streamErrors = read.errors;
    // The stream reports a failure as an error part and marks the step failed in onEnd.
    if (stepStates(db, caseId).agent === 'failed') throw Object.assign(new Error(read.errors[0] ?? 'Krok agenta nie powiódł się'), { code: 'AGENT_FAILED' });
  });

  const record = getCase(db, caseId)!;
  const evaluation = getLatestRuleEvaluation(db, caseId)!;
  const steps = stepStates(db, caseId);
  const jevRun = getLatestJevRun(db, caseId);
  const stored = getLatestProposal(db, caseId);
  const policy = getLatestPolicyOutcome(db, caseId)?.outcome ?? null;
  const hardOutcome = decide({
    caseType: record.type,
    reasonCategory: record.reasonCategory,
    rules: evaluation.results,
    jev: null,
    imageAnalysis: null,
    steps,
    thresholds: thresholds(config),
  });

  return {
    ...base,
    dbCaseId: caseId,
    proposal: stored && {
      version: stored.version, decision: stored.decision, outcome: stored.outcome, citedRuleIds: stored.citedRuleIds,
      routing: stored.routing, conflict: stored.conflict, source: stored.source,
    },
    policy: policy && { decision: policy.decision, routing: policy.routing, hard: policy.hard, appliedRuleIds: policy.appliedRuleIds },
    hardDecision: hardOutcome.hard ? hardOutcome.decision : null,
    policyInputs: {
      caseType: record.type,
      reasonCategory: record.reasonCategory,
      rules: evaluation.results,
      jev: jevRun ? jevRun.judgments : null,
      imageAnalysis: getLatestImageAnalysis(db, caseId),
      steps,
    },
    jevRun: jevRun && { requestId: jevRun.requestId, modelSnapshot: jevRun.modelSnapshot, rawAnswers: jevRun.rawAnswers },
    timings: { firstTokenSec, endSec },
    stepFailures: failures,
    streamErrors,
  };
}
