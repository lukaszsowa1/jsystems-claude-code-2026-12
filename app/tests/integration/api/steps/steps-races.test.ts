// Review fixes 4 and 5: a late step result never overwrites newer step state, and a case closed during the
// call never keeps a `running` step. Real vision and Jev calls (no model doubles); tests assert only state.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { POST as createCase } from '@/app/api/cases/route';
import { POST as skipStep } from '@/app/api/cases/[id]/steps/[step]/skip/route';
import { resetConfigForTests } from '@/server/config';
import { closeCase, getLatestImageAnalysis, getLatestJevRun, getLatestPolicyOutcome, getSteps, setStep } from '@/server/db';
import { ApiError } from '@/server/http/errors';
import { runImageAnalysis } from '@/server/pipeline/run-image-analysis';
import { runJev } from '@/server/pipeline/run-jev';
import { createCaseRequest, releaseDb, useFreshDb } from '../../../helpers/api';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let db: DatabaseSync;
beforeAll(() => {
  process.env.MODEL_LEDGER_FILE ??= join(mkdtempSync(join(tmpdir(), 'hsd-ledger-')), 'ledger.jsonl');
  db = useFreshDb();
});
afterAll(() => releaseDb(db));

const savedTimeout = process.env.STEP_TIMEOUT_MS;
afterEach(() => {
  if (savedTimeout === undefined) delete process.env.STEP_TIMEOUT_MS;
  else process.env.STEP_TIMEOUT_MS = savedTimeout;
  resetConfigForTests();
});

async function newCase(): Promise<number> {
  const res = await createCase(createCaseRequest());
  expect(res.status).toBe(201);
  return ((await res.json()) as Json).caseId;
}
async function skipImage(id: number): Promise<void> {
  const res = await skipStep(new Request(`http://localhost/api/cases/${id}/steps/image_analysis/skip`, { method: 'POST' }), {
    params: Promise.resolve({ id: String(id), step: 'image_analysis' }),
  });
  expect(res.status).toBe(200);
}
const step = (id: number, name: string) => getSteps(db, id).find((s) => s.step === name)!;
const decide = (id: number) =>
  closeCase(db, id, { decision: 'reject', source: 'human', proposalId: null, overrideReason: 'powód testowy wystarczająco długi' });
async function rejection(p: Promise<unknown>): Promise<ApiError> {
  const e = await p.then(
    () => null,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(ApiError);
  return e as ApiError;
}
const abortSoon = () => {
  process.env.STEP_TIMEOUT_MS = '1'; // the real call is aborted by the step timeout
  resetConfigForTests();
};

describe('case closed during a step call (no model result needed)', () => {
  it('image_analysis: step ends failed/CASE_CLOSED, nothing else is written', async () => {
    const id = await newCase();
    abortSoon();
    const policyVersion = getLatestPolicyOutcome(db, id)!.version;
    const p = runImageAnalysis(db, id);
    decide(id);
    const err = await rejection(p);
    expect(err.code).toBe('CASE_CLOSED');
    expect(step(id, 'image_analysis')).toMatchObject({ status: 'failed', lastErrorCode: 'CASE_CLOSED' });
    expect(getLatestImageAnalysis(db, id)).toBeNull();
    expect(getLatestPolicyOutcome(db, id)!.version).toBe(policyVersion);
  });

  it('jev: step ends failed/CASE_CLOSED, nothing else is written', async () => {
    const id = await newCase();
    await skipImage(id);
    abortSoon();
    const policyVersion = getLatestPolicyOutcome(db, id)!.version;
    const p = runJev(db, id);
    decide(id);
    const err = await rejection(p);
    expect(err.code).toBe('CASE_CLOSED');
    expect(step(id, 'jev')).toMatchObject({ status: 'failed', lastErrorCode: 'CASE_CLOSED' });
    expect(getLatestJevRun(db, id)).toBeNull();
    expect(getLatestPolicyOutcome(db, id)!.version).toBe(policyVersion);
  });
});

describe('late result after the step was re-claimed', () => {
  it('a late failure does not overwrite the newer running state', async () => {
    const id = await newCase();
    abortSoon();
    const p = runImageAnalysis(db, id);
    setStep(db, id, 'image_analysis', { status: 'running' }); // attempts 2: a newer claim
    const err = await rejection(p);
    expect(err.code).toBe('STEP_SUPERSEDED');
    expect(step(id, 'image_analysis')).toMatchObject({ status: 'running', attempts: 2, lastErrorCode: null });
  });

  it('image_analysis: a late real result is discarded (no analysis, no policy version)', async () => {
    const id = await newCase();
    const policyVersion = getLatestPolicyOutcome(db, id)!.version;
    const p = runImageAnalysis(db, id);
    setStep(db, id, 'image_analysis', { status: 'running' });
    const err = await rejection(p);
    expect(err.code).toBe('STEP_SUPERSEDED');
    expect(getLatestImageAnalysis(db, id)).toBeNull();
    expect(getLatestPolicyOutcome(db, id)!.version).toBe(policyVersion);
    expect(step(id, 'image_analysis')).toMatchObject({ status: 'running', attempts: 2 });
  });

  it('jev: a late real result is discarded (no run, no policy version)', async () => {
    const id = await newCase();
    await skipImage(id);
    const policyVersion = getLatestPolicyOutcome(db, id)!.version;
    const p = runJev(db, id);
    setStep(db, id, 'jev', { status: 'running' });
    const err = await rejection(p);
    expect(err.code).toBe('STEP_SUPERSEDED');
    expect(getLatestJevRun(db, id)).toBeNull();
    expect(getLatestPolicyOutcome(db, id)!.version).toBe(policyVersion);
    expect(step(id, 'jev')).toMatchObject({ status: 'running', attempts: 2 });
  });
});
