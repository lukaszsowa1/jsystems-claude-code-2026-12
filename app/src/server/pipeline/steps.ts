// Shared step helpers: case loading, claiming a step (atomic check + running), failure marking.
import type { StepName, StepStatus } from '@/domain/types';
import { t } from '@/lib/messages-pl';
import {
  getCase,
  getSteps,
  setStep,
  withTransaction,
  type CaseRecord,
} from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { ApiError } from '@/server/http/errors';
import { StepError, type StepErrorCode } from '@/server/openrouter/errors';
import { assertCanRun, assertCanSkip, type StepStates } from './state-machine';

export const RUNNABLE_STEPS = ['image_analysis', 'jev'] as const;
export type RunnableStep = (typeof RUNNABLE_STEPS)[number];

const REASONS: Record<StepErrorCode, string> = {
  UPSTREAM_TIMEOUT: 'przekroczono limit czasu',
  UPSTREAM_ERROR: 'usługa zewnętrzna zwróciła błąd',
  RATE_LIMITED: 'przekroczono limit zapytań',
  PROVIDER_CREDITS: 'brak środków u dostawcy modelu',
  INVALID_MODEL_OUTPUT: 'model zwrócił niepoprawną odpowiedź',
};

export function stepFailureMessage(step: StepName, code: StepErrorCode): string {
  return `${t.STEP_FAILED(t.STEP_LABELS[step])}: ${REASONS[code]}`;
}

export function loadCase(db: Db, id: number | null): CaseRecord {
  const record = id === null ? null : getCase(db, id);
  if (!record) throw new ApiError(404, 'CASE_NOT_FOUND', 'Nie znaleziono zgłoszenia');
  return record;
}

export function stepStates(db: Db, caseId: number): StepStates {
  const states: StepStates = { image_analysis: 'pending', jev: 'pending', agent: 'pending' };
  for (const s of getSteps(db, caseId)) states[s.step] = s.status;
  return states;
}

/** Re-reads the case status inside the caller's transaction (a decision may close it during a model call). */
export function assertStillOpen(db: Db, caseId: number): void {
  if (loadCase(db, caseId).status !== 'open') throw new ApiError(409, 'CASE_CLOSED', 'Zgłoszenie jest zamknięte');
}

/** Atomically checks the state machine and marks the step `running` (attempts + 1). Prevents double submit. */
export function claimStep(db: Db, caseId: number, step: RunnableStep): CaseRecord {
  return withTransaction(db, () => {
    const record = loadCase(db, caseId);
    assertCanRun(step, stepStates(db, caseId), record.status);
    setStep(db, caseId, step, { status: 'running' });
    return record;
  });
}

export function checkSkip(db: Db, caseId: number, step: StepName): CaseRecord {
  const record = loadCase(db, caseId);
  assertCanSkip(step, stepStates(db, caseId), record.status);
  return record;
}

export function markFailed(db: Db, caseId: number, step: StepName, error: StepError): void {
  setStep(db, caseId, step, { status: 'failed', errorCode: error.code, errorMessage: stepFailureMessage(step, error.code) });
}

export function setStepStatus(db: Db, caseId: number, step: StepName, status: StepStatus): void {
  setStep(db, caseId, step, { status });
}
