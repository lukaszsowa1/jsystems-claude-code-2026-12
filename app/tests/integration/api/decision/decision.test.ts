// Final decision endpoint: no model calls. Proposal rows are inserted directly (DB setup, not a model double).
import type { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createCase } from '@/app/api/cases/route';
import { GET as getCaseRoute } from '@/app/api/cases/[id]/route';
import { POST as decide } from '@/app/api/cases/[id]/decision/route';
import { getCase, getFinalDecision, getLatestPolicyOutcome, insertProposal } from '@/server/db';
import { createCaseRequest, getRequest, idContext, releaseDb, useFreshDb } from '../../../helpers/api';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let db: DatabaseSync;
beforeAll(() => {
  db = useFreshDb();
});
afterAll(() => releaseDb(db));

async function newCase(): Promise<number> {
  const res = await createCase(createCaseRequest());
  return ((await res.json()) as Json).caseId;
}
function addProposal(id: number, decision: 'accept' | 'reject' | 'partial_refund' | null): void {
  const outcome = getLatestPolicyOutcome(db, id)!;
  insertProposal(db, id, {
    policyOutcomeId: outcome.id,
    decision,
    outcome: decision === null ? null : 'none',
    citedRuleIds: ['C6'],
    knownIssueId: null,
    routing: decision === null ? 'human' : 'ready',
    routingReasons: [],
    conflict: null,
    customerInfoNeeded: null,
    source: 'agent',
    messageId: null,
  });
}
const post = async (id: number, body: unknown) => {
  const res = await decide(
    new Request(`http://localhost/api/cases/${id}/decision`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    idContext(id),
  );
  return { status: res.status, body: (await res.json()) as Json };
};

describe('POST /api/cases/{id}/decision', () => {
  it('confirm without a proposal (or with a decision-less one) is 409 NO_PROPOSAL', async () => {
    const id = await newCase();
    expect((await post(id, { action: 'confirm' })).body.error.code).toBe('NO_PROPOSAL');
    addProposal(id, null);
    const { status, body } = await post(id, { action: 'confirm' });
    expect(status).toBe(409);
    expect(body.error.code).toBe('NO_PROPOSAL');
    expect(getCase(db, id)!.status).toBe('open');
  });

  it('override with a 9-char reason is 400 OVERRIDE_REASON_TOO_SHORT; whitespace does not count', async () => {
    const id = await newCase();
    const a = await post(id, { action: 'override', decision: 'reject', reason: '123456789' });
    expect(a.status).toBe(400);
    expect(a.body.error.code).toBe('OVERRIDE_REASON_TOO_SHORT');
    expect(a.body.error.fields.reason).toBe('Powód musi mieć co najmniej 10 znaków');
    expect((await post(id, { action: 'override', decision: 'reject', reason: '   123456789   ' })).status).toBe(400);
    expect(getCase(db, id)!.status).toBe('open');
  });

  it('rejects malformed bodies with 400 VALIDATION_FAILED', async () => {
    const id = await newCase();
    expect((await post(id, { action: 'nope' })).body.error.code).toBe('VALIDATION_FAILED');
    expect((await post(id, '{nope')).body.error.code).toBe('VALIDATION_FAILED');
    expect((await post(id, { action: 'override', decision: 'maybe', reason: 'wystarczająco długi powód' })).status).toBe(400);
  });

  it('override to the same decision as the current proposal is 400 SAME_AS_PROPOSAL', async () => {
    const id = await newCase();
    addProposal(id, 'accept');
    const { status, body } = await post(id, { action: 'override', decision: 'accept', reason: 'wystarczająco długi powód' });
    expect(status).toBe(400);
    expect(body.error.code).toBe('SAME_AS_PROPOSAL');
    expect(getCase(db, id)!.status).toBe('open');
  });

  it('override without a proposal (agent unavailable, AC-45) closes with source human and the trimmed reason', async () => {
    const id = await newCase();
    const { status, body } = await post(id, { action: 'override', decision: 'reject', reason: '  Klient nie przedstawił dowodu  ' });
    expect(status).toBe(200);
    expect(body.finalDecision).toMatchObject({ decision: 'reject', source: 'human', proposalId: null, overrideReason: 'Klient nie przedstawił dowodu' });
    expect(getCase(db, id)!.status).toBe('closed');
  });

  it('override to a different decision closes with source human and links the proposal', async () => {
    const id = await newCase();
    addProposal(id, 'accept');
    const { status, body } = await post(id, { action: 'override', decision: 'reject', reason: 'Zdjęcie nie pokazuje usterki' });
    expect(status).toBe(200);
    expect(body.finalDecision).toMatchObject({ decision: 'reject', source: 'human', overrideReason: 'Zdjęcie nie pokazuje usterki' });
    expect(body.finalDecision.proposalId).not.toBeNull();
  });

  it('confirm after a proposal closes the case with the proposal decision and source ai; a second decision is 409', async () => {
    const id = await newCase();
    addProposal(id, 'partial_refund');
    const { status, body } = await post(id, { action: 'confirm' });
    expect(status).toBe(200);
    expect(body.finalDecision).toMatchObject({ decision: 'partial_refund', source: 'ai', overrideReason: null });
    expect(getFinalDecision(db, id)).toMatchObject({ decision: 'partial_refund', source: 'ai' });
    expect(getCase(db, id)!.status).toBe('closed');

    const again = await post(id, { action: 'confirm' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('CASE_CLOSED');
    const other = await post(id, { action: 'override', decision: 'reject', reason: 'wystarczająco długi powód' });
    expect(other.body.error.code).toBe('CASE_CLOSED');
    expect(getFinalDecision(db, id)!.decision).toBe('partial_refund');

    const vm = (await (await getCaseRoute(getRequest(`/api/cases/${id}`), idContext(id))).json()) as Json;
    expect(vm.finalDecision.source).toBe('ai');
  });

  it('404 for an unknown case', async () => {
    expect((await post(99999, { action: 'confirm' })).status).toBe(404);
  });
});
