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

/** A claim on a step: the case as loaded and the `attempts` value the claim produced. */
export interface StepClaim {
  record: CaseRecord;
  attempts: number;
}

export function stepAttempts(db: Db, caseId: number, step: StepName): number {
  return getSteps(db, caseId).find((s) => s.step === step)?.attempts ?? 0;
}

/** Atomically checks the state machine and marks the step `running` (attempts + 1). Prevents double submit. */
export function claimStep(db: Db, caseId: number, step: RunnableStep): StepClaim {
  return withTransaction(db, () => {
    const record = loadCase(db, caseId);
    assertCanRun(step, stepStates(db, caseId), record.status);
    setStep(db, caseId, step, { status: 'running' });
    return { record, attempts: stepAttempts(db, caseId, step) };
  });
}

/** True while the step is still `running` with the `attempts` value that was claimed. */
export function isClaimCurrent(db: Db, caseId: number, step: StepName, attempts: number): boolean {
  const s = getSteps(db, caseId).find((x) => x.step === step);
  return s !== undefined && s.status === 'running' && s.attempts === attempts;
}

export const STEP_SUPERSEDED_MESSAGE = 'Wynik kroku jest nieaktualny — krok został uruchomiony ponownie';

/** Call inside the transaction that stores a result: a result of a superseded claim is never stored. */
export function assertClaimCurrent(db: Db, caseId: number, step: StepName, attempts: number): void {
  if (!isClaimCurrent(db, caseId, step, attempts)) throw new ApiError(409, 'STEP_SUPERSEDED', STEP_SUPERSEDED_MESSAGE);
}

/**
 * A claimed step could not store its result (error, closed case or superseded claim). Writes the terminal state
 * only while the claim is still current: `CASE_CLOSED` when the case was closed meanwhile, else the given error.
 * Never leaves a current claim `running`. Returns the ApiError to throw.
 */
export function abandonClaim(db: Db, caseId: number, step: StepName, attempts: number, error: StepError | null): ApiError {
  return withTransaction(db, () => {
    const closed = loadCase(db, caseId).status !== 'open';
    const current = isClaimCurrent(db, caseId, step, attempts);
    if (current && closed) {
      setStep(db, caseId, step, { status: 'failed', errorCode: 'CASE_CLOSED', errorMessage: 'Zgłoszenie zostało zamknięte w trakcie kroku' });
    } else if (current && error) {
      markFailed(db, caseId, step, error);
    }
    if (closed) return new ApiError(409, 'CASE_CLOSED', 'Zgłoszenie jest zamknięte');
    if (!current) return new ApiError(409, 'STEP_SUPERSEDED', STEP_SUPERSEDED_MESSAGE);
    if (error) return new ApiError(error.httpStatus, error.code, stepFailureMessage(step, error.code));
    return new ApiError(409, 'STEP_SUPERSEDED', STEP_SUPERSEDED_MESSAGE);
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
