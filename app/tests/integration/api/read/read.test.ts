import { staleLimitMs } from '@/server/pipeline/view-model';
import type { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getCaseImage } from '@/app/api/cases/[id]/image/route';
import { GET as getCaseById } from '@/app/api/cases/[id]/route';
import { GET as listCases, POST as createCase } from '@/app/api/cases/route';
import { GET as getMeta } from '@/app/api/meta/route';
import { GET as getOrder } from '@/app/api/orders/[orderId]/route';
import { getConfig } from '@/server/config';
import { closeCase } from '@/server/db/repositories/decisions';
import { getSteps, setStep } from '@/server/db/repositories/steps';
import { createCaseRequest, getRequest, idContext, orderContext, releaseDb, sampleTableCounts, useFreshDb } from '../../../helpers/api';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let db: DatabaseSync;
let before: Record<string, number>;
const ids: number[] = [];

beforeAll(async () => {
  db = useFreshDb();
  before = sampleTableCounts(db);
  for (let i = 0; i < 2; i++) {
    const res = await createCase(createCaseRequest());
    expect(res.status).toBe(201);
    ids.push(((await res.json()) as { caseId: number }).caseId);
  }
});
afterAll(() => releaseDb(db));

describe('GET /api/meta', () => {
  it('returns business date, Polish labels, reasons per type and upload limits', async () => {
    const res = await getMeta();
    expect(res.status).toBe(200);
    const body = (await res.json()) as Json;
    expect(body.businessDate).toBe(getConfig().businessDate);
    expect(body.categories).toContainEqual({ value: 'laptop', label: 'Laptop' });
    expect(body.categories).toHaveLength(7);
    expect(body.reasonCategories.complaint).toContainEqual({ value: 'battery issue', label: 'Problem z baterią' });
    expect(body.reasonCategories.return).toHaveLength(3);
    expect(body.maxUploadBytes).toBe(10 * 1024 * 1024);
    expect(body.acceptedTypes).toEqual(['image/jpeg', 'image/png', 'image/webp']);
  });
});

describe('GET /api/orders/{orderId}', () => {
  it('returns the order 1 summary', async () => {
    const res = await getOrder(getRequest('/api/orders/1'), orderContext(1));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      orderId: 1,
      orderDate: '2024-07-12',
      status: 'completed',
      customer: { id: 681, name: expect.any(String) },
      items: [{ productId: 37, name: 'Pixelon Edge 27', category: 'smartphone', quantity: 1 }],
    });
  });

  it('returns one entry per distinct product with the quantity summed', async () => {
    const orderId = (db.prepare('SELECT order_id FROM order_items GROUP BY order_id HAVING COUNT(DISTINCT product_id) > 1 ORDER BY order_id LIMIT 1').get() as { order_id: number }).order_id;
    const expected = db
      .prepare('SELECT product_id, SUM(quantity) AS q FROM order_items WHERE order_id = ? GROUP BY product_id ORDER BY MIN(id)')
      .all(orderId) as { product_id: number; q: number }[];
    const body = (await (await getOrder(getRequest(`/api/orders/${orderId}`), orderContext(orderId))).json()) as Json;
    expect(body.items.map((i: Json) => [i.productId, i.quantity])).toEqual(expected.map((e) => [e.product_id, e.q]));
  });

  it.each(['abc', '0', '-3', '1.5', '1234567890'])('rejects %s with 400 INVALID_ORDER_ID', async (value) => {
    const res = await getOrder(getRequest(`/api/orders/${value}`), orderContext(value));
    expect(res.status).toBe(400);
    expect(((await res.json()) as Json).error.code).toBe('INVALID_ORDER_ID');
  });

  it('returns 404 with the exact Polish message for an unknown order', async () => {
    const res = await getOrder(getRequest('/api/orders/999999'), orderContext(999999));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'ORDER_NOT_FOUND', message: 'Nie znaleziono zamówienia 999999' } });
  });
});

describe('GET /api/cases/{id}', () => {
  it('round-trips the created case as a full view model', async () => {
    const res = await getCaseById(getRequest(`/api/cases/${ids[0]}`), idContext(ids[0]));
    expect(res.status).toBe(200);
    const vm = (await res.json()) as Json;
    expect(vm.case).toMatchObject({
      id: ids[0],
      caseNumber: `HSD-${String(ids[0]).padStart(6, '0')}`,
      status: 'open',
      type: 'complaint',
      form: { orderNumber: '1', category: 'smartphone', model: 'Pixelon Edge 27', purchaseDate: '2024-07-12' },
      facts: { orderState: 'verified_completed', orderId: 1, productId: 37, effectivePurchaseDate: '2024-07-12' },
    });
    expect(vm.steps.map((s: Json) => [s.step, s.status])).toEqual([
      ['image_analysis', 'pending'],
      ['jev', 'pending'],
      ['agent', 'pending'],
    ]);
    expect(vm.ruleResults.latest.version).toBe(1);
    expect(vm.ruleResults.versions).toHaveLength(1);
    expect(vm.imageAnalysis).toBeNull();
    expect(vm.jevRuns).toEqual([]);
    expect(vm.policyOutcome.outcome.routing).toBeDefined();
    expect(vm.proposals).toEqual([]);
    expect(vm.messages).toEqual([]);
    expect(vm.finalDecision).toBeNull();
    expect(JSON.stringify(vm)).not.toContain('image_jpeg');
  });

  it('returns 404 CASE_NOT_FOUND for unknown and malformed ids', async () => {
    for (const id of ['99999', 'abc']) {
      const res = await getCaseById(getRequest(`/api/cases/${id}`), idContext(id));
      expect(res.status).toBe(404);
      expect(((await res.json()) as Json).error.code).toBe('CASE_NOT_FOUND');
    }
  });

  it('reports and persists a stale running step as failed with UPSTREAM_TIMEOUT', async () => {
    setStep(db, ids[1], 'image_analysis', { status: 'running' });
    db.prepare("UPDATE app_case_steps SET updated_at = ? WHERE case_id = ? AND step = 'image_analysis'").run(
      new Date(Date.now() - staleLimitMs(getConfig().stepTimeoutMs) - 5000).toISOString(),
      ids[1],
    );
    const vm = (await (await getCaseById(getRequest(`/api/cases/${ids[1]}`), idContext(ids[1]))).json()) as Json;
    const step = vm.steps.find((s: Json) => s.step === 'image_analysis');
    expect(step.status).toBe('failed');
    expect(step.error.code).toBe('UPSTREAM_TIMEOUT');
    expect(getSteps(db, ids[1]).find((s) => s.step === 'image_analysis')).toMatchObject({ status: 'failed', lastErrorCode: 'UPSTREAM_TIMEOUT' });
  });

  it('keeps a fresh running step running', async () => {
    setStep(db, ids[0], 'image_analysis', { status: 'running' });
    const vm = (await (await getCaseById(getRequest(`/api/cases/${ids[0]}`), idContext(ids[0]))).json()) as Json;
    expect(vm.steps.find((s: Json) => s.step === 'image_analysis').status).toBe('running');
    setStep(db, ids[0], 'image_analysis', { status: 'pending', attempts: 0 });
  });
});

describe('GET /api/cases/{id}/image', () => {
  it('returns JPEG bytes with a private cache header', async () => {
    const res = await getCaseImage(getRequest(`/api/cases/${ids[0]}/image`), idContext(ids[0]));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.get('cache-control')).toBe('private, max-age=3600');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  });

  it('returns 404 for an unknown case', async () => {
    const res = await getCaseImage(getRequest('/api/cases/99999/image'), idContext(99999));
    expect(res.status).toBe(404);
    expect(((await res.json()) as Json).error.code).toBe('CASE_NOT_FOUND');
  });
});

describe('GET /api/cases', () => {
  it('lists newest first with paging metadata', async () => {
    const res = await listCases(getRequest('/api/cases'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Json;
    expect(body).toMatchObject({ total: 2, page: 1, pageSize: 50 });
    expect(body.rows.map((r: Json) => r.id)).toEqual([ids[1], ids[0]]);
    expect(body.rows[0]).toMatchObject({ type: 'complaint', productName: 'Pixelon Edge 27', status: 'open', finalDecision: null });
  });

  it('filters by status and returns an empty page past the end', async () => {
    closeCase(db, ids[0], { decision: 'accept', source: 'ai', proposalId: null, overrideReason: null });
    const closed = (await (await listCases(getRequest('/api/cases?status=closed'))).json()) as Json;
    expect(closed.rows.map((r: Json) => r.id)).toEqual([ids[0]]);
    expect(closed.total).toBe(1);
    const open = (await (await listCases(getRequest('/api/cases?status=open'))).json()) as Json;
    expect(open.rows.map((r: Json) => r.id)).toEqual([ids[1]]);
    const page2 = (await (await listCases(getRequest('/api/cases?status=all&page=2'))).json()) as Json;
    expect(page2).toMatchObject({ rows: [], total: 2, page: 2 });
  });

  it('does not persist a stale step of a closed case (AC-43)', async () => {
    setStep(db, ids[0], 'jev', { status: 'running' });
    db.prepare("UPDATE app_case_steps SET updated_at = ? WHERE case_id = ? AND step = 'jev'").run(
      new Date(Date.now() - staleLimitMs(getConfig().stepTimeoutMs) - 5000).toISOString(),
      ids[0],
    );
    const vm = (await (await getCaseById(getRequest(`/api/cases/${ids[0]}`), idContext(ids[0]))).json()) as Json;
    expect(vm.case.status).toBe('closed');
    expect(vm.finalDecision).toMatchObject({ decision: 'accept', source: 'ai' });
    expect(vm.steps.find((s: Json) => s.step === 'jev').status).toBe('failed');
    expect(getSteps(db, ids[0]).find((s) => s.step === 'jev')?.status).toBe('running');
  });

  it('rejects an invalid status or page with 400', async () => {
    for (const q of ['status=bogus', 'page=0', 'page=abc']) {
      const res = await listCases(getRequest(`/api/cases?${q}`));
      expect(res.status).toBe(400);
      expect(((await res.json()) as Json).error.code).toBe('INVALID_QUERY');
    }
  });
});

describe('sample data', () => {
  it('is unchanged after the suite (AC-48)', () => {
    expect(sampleTableCounts(db)).toEqual(before);
  });
});
