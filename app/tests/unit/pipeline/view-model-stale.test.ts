// Review fix 4: the stale-step sweep must cover the image step's own retry (2 x STEP_TIMEOUT_MS + margin).
import type { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createCase } from '@/app/api/cases/route';
import { setStep } from '@/server/db';
import { getCaseViewModel } from '@/server/pipeline/view-model';
import { createCaseRequest, releaseDb, useFreshDb } from '../../helpers/api';

let db: DatabaseSync;
beforeAll(() => {
  db = useFreshDb();
});
afterAll(() => releaseDb(db));

const TIMEOUT = 60_000;

async function runningCase(): Promise<number> {
  const res = await createCase(createCaseRequest());
  const id = ((await res.json()) as { caseId: number }).caseId;
  setStep(db, id, 'image_analysis', { status: 'running' });
  return id;
}
const status = (id: number, ageMs: number) =>
  getCaseViewModel(db, id, TIMEOUT, Date.now() + ageMs)!.steps.find((s) => s.step === 'image_analysis')!.status;

describe('stale running step sweep', () => {
  it('keeps a step running while its retry can still be in flight (1.5 x timeout)', async () => {
    expect(status(await runningCase(), 1.5 * TIMEOUT)).toBe('running');
  });
  it('fails a step older than 2 x timeout plus margin', async () => {
    expect(status(await runningCase(), 2 * TIMEOUT + 60_000)).toBe('failed');
  });
});
