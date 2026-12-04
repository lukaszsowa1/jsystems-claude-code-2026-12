import type { StepName, StepStatus } from '@/domain/types';
import { STEP_NAMES } from '@/domain/types';
import { nowIso, type Db, type Row } from './shared';

export interface StepState {
  step: StepName;
  status: StepStatus;
  attempts: number;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  updatedAt: string;
}

export function getSteps(db: Db, caseId: number): StepState[] {
  const rows = db.prepare('SELECT step, status, attempts, last_error_code, last_error_message, updated_at FROM app_case_steps WHERE case_id = ?').all(caseId) as Row[];
  return rows
    .map((r) => ({
      step: r.step as StepName,
      status: r.status as StepStatus,
      attempts: r.attempts as number,
      lastErrorCode: r.last_error_code as string | null,
      lastErrorMessage: r.last_error_message as string | null,
      updatedAt: r.updated_at as string,
    }))
    .sort((a, b) => STEP_NAMES.indexOf(a.step) - STEP_NAMES.indexOf(b.step));
}

export interface StepUpdate {
  status: StepStatus;
  /** Defaults to the stored value, plus one when the new status is `running`. */
  attempts?: number;
  errorCode?: string | null;
  errorMessage?: string | null;
}

/** Upsert. A non-failed status clears the stored error unless one is given. */
export function setStep(db: Db, caseId: number, step: StepName, update: StepUpdate): void {
  const existing = db.prepare('SELECT attempts FROM app_case_steps WHERE case_id = ? AND step = ?').get(caseId, step) as { attempts: number } | undefined;
  const attempts = update.attempts ?? (existing?.attempts ?? 0) + (update.status === 'running' ? 1 : 0);
  db.prepare(
    `INSERT INTO app_case_steps (case_id, step, status, attempts, last_error_code, last_error_message, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (case_id, step) DO UPDATE SET status = excluded.status, attempts = excluded.attempts,
       last_error_code = excluded.last_error_code, last_error_message = excluded.last_error_message, updated_at = excluded.updated_at`,
  ).run(caseId, step, update.status, attempts, update.errorCode ?? null, update.errorMessage ?? null, nowIso());
}
