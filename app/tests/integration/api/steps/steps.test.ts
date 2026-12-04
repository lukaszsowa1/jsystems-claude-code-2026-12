// Real vision + Jev calls (no model doubles) against a fresh SQLite copy. Tests never assert what a model decides.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { POST as createCase } from '@/app/api/cases/route';
import { GET as getCaseRoute } from '@/app/api/cases/[id]/route';
import { POST as runStep } from '@/app/api/cases/[id]/steps/[step]/route';
import { POST as skipStep } from '@/app/api/cases/[id]/steps/[step]/skip/route';
import { resetConfigForTests } from '@/server/config';
import { appendMessages, closeCase, getLatestPolicyOutcome, getSteps, listMessages } from '@/server/db';
import { createCaseRequest, getRequest, idContext, releaseDb, useFreshDb } from '../../../helpers/api';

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

async function newCase(overrides: Record<string, string | null> = {}): Promise<number> {
  const res = await createCase(createCaseRequest(overrides));
  expect(res.status).toBe(201);
  return ((await res.json()) as Json).caseId;
}
const ctx = (id: number, step: string) => ({ params: Promise.resolve({ id: String(id), step }) });
const call = async (fn: typeof runStep, id: number, step: string) => {
  const res = await fn(new Request(`http://localhost/api/cases/${id}/steps/${step}`, { method: 'POST' }), ctx(id, step));
  return { status: res.status, body: (await res.json()) as Json };
};
const run = (id: number, step: string) => call(runStep, id, step);
const skip = (id: number, step: string) => call(skipStep, id, step);
const stepStatus = (id: number) => Object.fromEntries(getSteps(db, id).map((s) => [s.step, s.status]));

describe('step order and skip (no model calls)', () => {
  it('rejects jev before image_analysis with 409 STEP_ORDER', async () => {
    const id = await newCase();
    const { status, body } = await run(id, 'jev');
    expect(status).toBe(409);
    expect(body.error.code).toBe('STEP_ORDER');
    expect(stepStatus(id).jev).toBe('pending');
  });

  it('404 for an unknown case or step, and agent cannot be run here', async () => {
    const id = await newCase();
    expect((await run(99999, 'image_analysis')).status).toBe(404);
    expect((await run(id, 'nope')).status).toBe(404);
    const agent = await run(id, 'agent');
    expect(agent.status).toBe(400);
    expect(agent.body.error.code).toBe('STEP_NOT_RUNNABLE');
  });

  it('skipping a pending image step routes to a human with the exact Polish reason', async () => {
    const id = await newCase();
    const { status, body } = await skip(id, 'image_analysis');
    expect(status).toBe(200);
    expect(body.steps.find((s: Json) => s.step === 'image_analysis').status).toBe('skipped');
    expect(body.policyOutcome.outcome.routing).toBe('human');
    expect(body.policyOutcome.outcome.routingReasons.map((r: Json) => r.text)).toContain('brak wyniku kroku Analiza zdjęcia');
    expect(getLatestPolicyOutcome(db, id)!.version).toBe(2);
  });

  it('skips the whole chain in order and rejects agent skip before jev', async () => {
    const id = await newCase();
    expect((await skip(id, 'agent')).body.error.code).toBe('STEP_ORDER');
    expect((await skip(id, 'image_analysis')).status).toBe(200);
    expect((await skip(id, 'agent')).body.error.code).toBe('STEP_ORDER');
    expect((await skip(id, 'jev')).status).toBe(200);
    const last = await skip(id, 'agent');
    expect(last.status).toBe(200);
    expect(stepStatus(id)).toEqual({ image_analysis: 'skipped', jev: 'skipped', agent: 'skipped' });
    expect(last.body.policyOutcome.outcome.routing).toBe('human');
    expect((await skip(id, 'agent')).body.error.code).toBe('STEP_ORDER'); // already skipped: not pending/failed
  });

  it('closed cases reject run and skip with 409 CASE_CLOSED (AC-43)', async () => {
    const id = await newCase();
    closeCase(db, id, { decision: 'reject', source: 'human', proposalId: null, overrideReason: 'powód testowy wystarczająco długi' });
    expect((await run(id, 'image_analysis')).body.error.code).toBe('CASE_CLOSED');
    expect((await skip(id, 'image_analysis')).body.error.code).toBe('CASE_CLOSED');
    expect(stepStatus(id).image_analysis).toBe('pending');
  });
});

describe('real timeout path (STEP_TIMEOUT_MS=50)', () => {
  it('fails the image step with UPSTREAM_TIMEOUT 504, then skip routes to a human', async () => {
    process.env.STEP_TIMEOUT_MS = '50';
    resetConfigForTests();
    const id = await newCase();
    const { status, body } = await run(id, 'image_analysis');
    expect(status).toBe(504);
    expect(body.error.code).toBe('UPSTREAM_TIMEOUT');
    expect(body.error.message).toMatch(/^Krok Analiza zdjęcia nie powiódł się/);
    const vm = (await (await getCaseRoute(getRequest(`/api/cases/${id}`), idContext(id))).json()) as Json;
    const image = vm.steps.find((s: Json) => s.step === 'image_analysis');
    expect(image).toMatchObject({ status: 'failed', attempts: 1, error: { code: 'UPSTREAM_TIMEOUT' } });

    const skipped = await skip(id, 'image_analysis');
    expect(skipped.status).toBe(200);
    expect(skipped.body.policyOutcome.outcome.routing).toBe('human');
    expect(skipped.body.policyOutcome.outcome.routingReasons.map((r: Json) => r.text)).toContain('brak wyniku kroku Analiza zdjęcia');
  });

  it('retry with the normal timeout after a failure succeeds (attempts 2)', async () => {
    process.env.STEP_TIMEOUT_MS = '50';
    resetConfigForTests();
    const id = await newCase();
    expect((await run(id, 'image_analysis')).status).toBe(504);
    process.env.STEP_TIMEOUT_MS = savedTimeout ?? '60000';
    resetConfigForTests();
    const started = performance.now();
    const retry = await run(id, 'image_analysis');
    console.log(`T17 image retry: ${Math.round(performance.now() - started)} ms`);
    expect(retry.status).toBe(200);
    expect(retry.body.status).toBe('done');
    expect(getSteps(db, id).find((s) => s.step === 'image_analysis')).toMatchObject({ status: 'done', attempts: 2, lastErrorCode: null });
  });
});

describe('real image analysis and Jev', () => {
  let id: number;
  beforeAll(async () => {
    id = await newCase();
  });

  it('double POST of a running step: one 200, one 409 STEP_RUNNING; result stored once', async () => {
    const started = performance.now();
    const [a, b] = await Promise.all([run(id, 'image_analysis'), run(id, 'image_analysis')]);
    console.log(`T17 image step: ${Math.round(performance.now() - started)} ms`);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    const winner = a.status === 200 ? a : b;
    expect(loser.body.error.code).toBe('STEP_RUNNING');
    expect(winner.body.step).toBe('image_analysis');
    expect(winner.body.status).toBe('done');
    expect(winner.body.imageAnalysis.kind).toBe('complaint');
    expect(winner.body.policyOutcome.version).toBe(2);
    expect(stepStatus(id).image_analysis).toBe('done');
  });

  it('image_analysis already done: 409 STEP_ORDER; skip of a done step: 409', async () => {
    expect((await run(id, 'image_analysis')).body.error.code).toBe('STEP_ORDER');
    expect((await skip(id, 'image_analysis')).status).toBe(409);
  });

  it('jev step returns 4 judgments and a new policy outcome; no system event for v1', async () => {
    const started = performance.now();
    const { status, body } = await run(id, 'jev');
    console.log(`T17 jev step v1: ${Math.round(performance.now() - started)} ms cost=${body.jevRun?.costUsd}`);
    expect(status).toBe(200);
    expect(body.status).toBe('done');
    expect(body.jevRun.version).toBe(1);
    expect(body.jevRun.judgments).toHaveLength(4);
    expect(body.jevRun.state.photo.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(body.policyOutcome.jevRunId).toBe(body.jevRun.id);
    expect(body.policyOutcome.version).toBe(3);
    expect(listMessages(db, id)).toHaveLength(0);
    expect(stepStatus(id).jev).toBe('done');
  });

  it('jev re-run creates version 2 and a "Nowa ocena Jev (v2)" system event', async () => {
    appendMessages(db, id, [{ id: 'u-1', role: 'user', parts: [{ type: 'text', text: 'Klient dodał, że bateria spuchła.' }] }]);
    const started = performance.now();
    const { status, body } = await run(id, 'jev');
    console.log(`T17 jev step v2: ${Math.round(performance.now() - started)} ms cost=${body.jevRun?.costUsd}`);
    expect(status).toBe(200);
    expect(body.jevRun.version).toBe(2);
    expect(body.jevRun.state.conversation_notes).toContain('bateria spuchła');
    expect(body.policyOutcome.version).toBe(4);
    const events = listMessages(db, id).filter((m) => m.role === 'system_event');
    expect(events).toHaveLength(1);
    expect((events[0].parts[0] as { text: string }).text).toMatch(/^Nowa ocena Jev \(v2\): /);
  });
});
