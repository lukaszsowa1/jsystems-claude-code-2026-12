// Pipeline state machine (ADR-001 section 3.1, binding): preconditions for running and skipping a step.
// Pure: no I/O. Violations throw ApiError (409).
import type { StepName, StepStatus } from '@/domain/types';
import { ApiError } from '@/server/http/errors';

export type StepStates = Record<StepName, StepStatus>;
export type CaseStatus = 'open' | 'closed';

const PREREQUISITE: Record<StepName, StepName | null> = { image_analysis: null, jev: 'image_analysis', agent: 'jev' };
const SETTLED: readonly StepStatus[] = ['done', 'skipped'];

function assertOpen(caseStatus: CaseStatus): void {
  if (caseStatus === 'closed') throw new ApiError(409, 'CASE_CLOSED', 'Zgłoszenie jest zamknięte');
}

function assertPrerequisite(step: StepName, states: StepStates): void {
  const before = PREREQUISITE[step];
  if (before && !SETTLED.includes(states[before])) {
    throw new ApiError(409, 'STEP_ORDER', `Najpierw zakończ lub pomiń krok: ${before}`);
  }
}

function assertNotRunning(step: StepName, states: StepStates): void {
  if (states[step] === 'running') throw new ApiError(409, 'STEP_RUNNING', 'Ten krok jest już w toku');
}

/** Starting a step. `jev` may re-run after `done`; `image_analysis` only from pending or failed. */
export function assertCanRun(step: StepName, states: StepStates, caseStatus: CaseStatus): void {
  assertOpen(caseStatus);
  assertNotRunning(step, states);
  assertPrerequisite(step, states);
  const own = states[step];
  if (step !== 'jev' && own !== 'pending' && own !== 'failed') {
    throw new ApiError(409, 'STEP_ORDER', 'Ten krok został już zakończony lub pominięty');
  }
}

/** Skipping a step: only from pending or failed (a done or already skipped step is 409). */
export function assertCanSkip(step: StepName, states: StepStates, caseStatus: CaseStatus): void {
  assertOpen(caseStatus);
  assertNotRunning(step, states);
  assertPrerequisite(step, states);
  const own = states[step];
  if (own !== 'pending' && own !== 'failed') {
    throw new ApiError(409, 'STEP_ORDER', 'Tego kroku nie można pominąć: został już zakończony lub pominięty');
  }
}
