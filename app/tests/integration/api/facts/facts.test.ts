// Fact correction: no model calls, real SQLite copy.
import type { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createCase } from '@/app/api/cases/route';
import { PATCH as patchFacts } from '@/app/api/cases/[id]/facts/route';
import { closeCase, getCase, getLatestPolicyOutcome, listMessages, listRuleEvaluations } from '@/server/db';
import { createCaseRequest, idContext, releaseDb, useFreshDb } from '../../../helpers/api';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let db: DatabaseSync;
beforeAll(() => {
  db = useFreshDb();
});
afterAll(() => releaseDb(db));

// A return without an order number: effective purchase date = the form date, so the window depends on it.
const RETURN_FIELDS = {
  type: 'return',
  reasonCategory: 'changed mind',
  orderNumber: null,
  category: 'laptop',
  model: 'Nexon X15',
  purchaseDate: '2026-06-10',
  description: null,
};

async function newReturn(): Promise<number> {
  const res = await createCase(createCaseRequest({ ...RETURN_FIELDS }));
  expect(res.status).toBe(201);
  return ((await res.json()) as Json).caseId;
}
const patch = async (id: number, body: unknown) => {
  const res = await patchFacts(
    new Request(`http://localhost/api/cases/${id}/facts`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    idContext(id),
  );
  return { status: res.status, body: (await res.json()) as Json };
};

describe('PATCH /api/cases/{id}/facts', () => {
  it('moving the purchase date inside the return window flips R5 and adds rule evaluation v2 and a system event', async () => {
    const id = await newReturn();
    const before = getLatestPolicyOutcome(db, id)!;
    expect(before.outcome).toMatchObject({ decision: 'reject', hard: true, appliedRuleIds: ['R5'] });

    const { status, body } = await patch(id, { purchaseDate: '2026-06-20' });
    expect(status).toBe(200);
    expect(body.ruleResults.derived.returnWindow).toBe('open');
    expect(body.policyOutcome.outcome.hard).toBe(false);
    expect(body.policyOutcome.version).toBe(before.version + 1);
    expect(body.orderWarnings).toEqual([]);

    const evaluations = listRuleEvaluations(db, id);
    expect(evaluations.map((e) => [e.version, e.trigger])).toEqual([
      [1, 'created'],
      [2, 'facts_changed'],
    ]);
    expect(evaluations[1].facts.effectivePurchaseDate).toBe('2026-06-20');
    expect(getCase(db, id)).toMatchObject({ formPurchaseDate: '2026-06-20', effectivePurchaseDate: '2026-06-20' });

    const events = listMessages(db, id);
    expect(events).toHaveLength(1);
    expect(events[0].role).toBe('system_event');
    expect((events[0].parts[0] as { text: string }).text).toMatch(
      /^Zmieniono dane sprawy: data zakupu 2026-06-10 → 2026-06-20; nowe wyniki reguł: .+/,
    );
  });

  it('a future purchase date is 400 with a field error and changes nothing', async () => {
    const id = await newReturn();
    const { status, body } = await patch(id, { purchaseDate: '2099-01-01' });
    expect(status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.fields.purchaseDate).toMatch(/Data zakupu nie może być późniejsza/);
    expect(listRuleEvaluations(db, id)).toHaveLength(1);
    expect(listMessages(db, id)).toHaveLength(0);
  });

  it('rejects an empty body, bad JSON and unknown fields with 400', async () => {
    const id = await newReturn();
    expect((await patch(id, {})).status).toBe(400);
    expect((await patch(id, '{nope')).status).toBe(400);
    expect((await patch(id, { purchaseDate: '2026-06-20', description: 'x' })).status).toBe(400);
  });

  it('setting an order number re-resolves the facts from the order', async () => {
    const id = await newReturn();
    const { status, body } = await patch(id, { orderNumber: '1' });
    expect(status).toBe(200);
    expect(body.ruleResults.derived.orderState).toBe('verified_completed');
    expect(getCase(db, id)).toMatchObject({ orderId: 1, orderState: 'verified_completed' });
    const text = (listMessages(db, id)[0].parts[0] as { text: string }).text;
    expect(text).toContain('numer zamówienia brak → 1');
  });

  it('404 for an unknown case, 409 CASE_CLOSED for a closed one (AC-43)', async () => {
    expect((await patch(99999, { purchaseDate: '2026-06-20' })).status).toBe(404);
    const id = await newReturn();
    closeCase(db, id, { decision: 'reject', source: 'human', proposalId: null, overrideReason: 'powód testowy wystarczająco długi' });
    const { status, body } = await patch(id, { purchaseDate: '2026-06-20' });
    expect(status).toBe(409);
    expect(body.error.code).toBe('CASE_CLOSED');
    expect(listRuleEvaluations(db, id)).toHaveLength(1);
  });
});
