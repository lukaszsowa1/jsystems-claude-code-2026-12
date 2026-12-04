// Review fix 3: confirm refuses an outdated proposal (409 PROPOSAL_OUTDATED); override stays allowed. No model calls.
import type { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createCase } from '@/app/api/cases/route';
import { PATCH as patchFacts } from '@/app/api/cases/[id]/facts/route';
import { POST as decide } from '@/app/api/cases/[id]/decision/route';
import { getCase, getLatestPolicyOutcome, insertProposal } from '@/server/db';
import { createCaseRequest, idContext, releaseDb, useFreshDb } from '../../../helpers/api';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let db: DatabaseSync;
beforeAll(() => {
  db = useFreshDb();
});
afterAll(() => releaseDb(db));

const post = async (id: number, body: unknown) => {
  const res = await decide(
    new Request(`http://localhost/api/cases/${id}/decision`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    idContext(id),
  );
  return { status: res.status, body: (await res.json()) as Json };
};

describe('confirm with an outdated proposal', () => {
  it('409 PROPOSAL_OUTDATED after the policy changed; override still closes the case', async () => {
    const res = await createCase(createCaseRequest({ orderNumber: null, category: 'laptop', model: 'Nexon X15', purchaseDate: '2025-11-15' }));
    const id = ((await res.json()) as Json).caseId;
    const soft = getLatestPolicyOutcome(db, id)!;
    expect(soft.outcome.hard).toBe(false);
    insertProposal(db, id, {
      policyOutcomeId: soft.id, decision: 'accept', outcome: 'none', citedRuleIds: ['C6'], knownIssueId: null, routing: 'ready',
      routingReasons: [], conflict: null, customerInfoNeeded: null, source: 'agent', messageId: null,
    });
    const patch = await patchFacts(
      new Request(`http://localhost/api/cases/${id}/facts`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ purchaseDate: '2023-03-10' }) }),
      idContext(id),
    );
    expect(patch.status).toBe(200);
    expect(getLatestPolicyOutcome(db, id)!.outcome.hard).toBe(true);

    const confirm = await post(id, { action: 'confirm' });
    expect(confirm.status).toBe(409);
    expect(confirm.body.error.code).toBe('PROPOSAL_OUTDATED');
    expect(confirm.body.error.message).toBe('Propozycja jest nieaktualna — poproś asystenta o nową propozycję lub zmień decyzję ręcznie');
    expect(getCase(db, id)!.status).toBe('open');

    const override = await post(id, { action: 'override', decision: 'reject', reason: 'Gwarancja wygasła, decyzja ręczna' });
    expect(override.status).toBe(200);
    expect(getCase(db, id)!.status).toBe('closed');
  });
});
