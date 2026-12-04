import type { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createCase } from '@/app/api/cases/route';
import { getConfig } from '@/server/config';
import { getCase, getCaseImage } from '@/server/db/repositories/cases';
import { getLatestPolicyOutcome } from '@/server/db/repositories/policyOutcomes';
import { getLatestRuleEvaluation } from '@/server/db/repositories/ruleEvaluations';
import { createCaseRequest, examplePhoto, releaseDb, sampleTableCounts, useFreshDb } from '../../../helpers/api';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let db: DatabaseSync;
let before: Record<string, number>;
beforeAll(() => {
  db = useFreshDb();
  before = sampleTableCounts(db);
});
afterAll(() => releaseDb(db));

const post = async (overrides: Record<string, string | null> = {}, photo?: File | null) => {
  const res = await createCase(photo === undefined ? createCaseRequest(overrides) : createCaseRequest(overrides, photo));
  return { status: res.status, body: (await res.json()) as Json };
};

describe('POST /api/cases', () => {
  it('creates the first complaint for order 1 in under 3 s with a compressed image (TAC-05)', async () => {
    const started = performance.now();
    const { status, body } = await post();
    const elapsed = performance.now() - started;
    expect(status).toBe(201);
    expect(elapsed).toBeLessThan(3000);
    expect(body.caseNumber).toBe('HSD-000001');
    expect(body.orderWarnings).toEqual([]);
    expect(body.ruleResults.derived.orderState).toBe('verified_completed');
    expect(body.panelWarning).toBeNull();

    const stored = getCase(db, body.caseId)!;
    expect(stored.image.width).toBeLessThanOrEqual(1568);
    expect(stored.image.height).toBeLessThanOrEqual(1568);
    const meta = await sharp(Buffer.from(getCaseImage(db, body.caseId)!.jpeg)).metadata();
    expect(meta.format).toBe('jpeg');
    expect(stored.effectivePurchaseDate).toBe('2024-07-12');
    expect(stored.configSnapshot).toMatchObject({ businessDate: getConfig().businessDate });
    expect(JSON.stringify(stored.configSnapshot)).not.toMatch(/sk-or|apiKey/i);
  });

  it('stores rule evaluation v1 and the initial policy outcome (no Jev: human routing)', async () => {
    const { body } = await post();
    expect(getLatestRuleEvaluation(db, body.caseId)?.version).toBe(1);
    const outcome = getLatestPolicyOutcome(db, body.caseId)!.outcome;
    expect(outcome.routing).toBe('human');
    expect(outcome.hard).toBe(false);
  });

  it('accepts a WebP photo', async () => {
    const { status } = await post({}, examplePhoto('laptop-2.webp'));
    expect(status).toBe(201);
  });

  it('processes an unknown order as not_found with the panel warning (AC-10)', async () => {
    const { status, body } = await post({ orderNumber: '999999' });
    expect(status).toBe(201);
    expect(body.ruleResults.derived.orderState).toBe('not_found');
    expect(body.panelWarning).toBe('Nie znaleziono zamówienia — decyzja na podstawie danych z formularza');
    expect(getCase(db, body.caseId)).toMatchObject({ orderState: 'not_found', effectivePurchaseDate: '2024-07-12', orderId: null });
  });

  it('requires a product choice for a multi-product order', async () => {
    const orderId = (db.prepare('SELECT order_id FROM order_items GROUP BY order_id HAVING COUNT(DISTINCT product_id) > 1 ORDER BY order_id LIMIT 1').get() as { order_id: number }).order_id;
    const { status, body } = await post({ orderNumber: String(orderId) });
    expect(status).toBe(400);
    expect(body.error.code).toBe('PRODUCT_SELECTION_REQUIRED');
    expect(typeof body.error.message).toBe('string');

    const items = db.prepare('SELECT DISTINCT product_id FROM order_items WHERE order_id = ? ORDER BY product_id').all(orderId) as { product_id: number }[];
    const chosen = items[0].product_id;
    const ok = await post({ orderNumber: String(orderId), productId: String(chosen) });
    expect(ok.status).toBe(201);
    expect(getCase(db, ok.body.caseId)!.productId).toBe(chosen);
  });

  it('rejects a product that is not in the order', async () => {
    const { status, body } = await post({ productId: '1' }); // order 1 holds product 37 only
    expect(status).toBe(400);
    expect(body.error.code).toBe('PRODUCT_NOT_IN_ORDER');
  });

  it('rejects a future purchase date with the AC-04 text', async () => {
    const { status, body } = await post({ purchaseDate: '2099-01-01' });
    expect(status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.fields.purchaseDate).toBe(`Data zakupu nie może być późniejsza niż data bieżąca (${getConfig().businessDate})`);
  });

  it('requires a description for a complaint', async () => {
    const { status, body } = await post({ description: null });
    expect(status).toBe(400);
    expect(body.error.fields.description).toBe('Opis jest wymagany dla reklamacji');
  });

  it('allows a return without a description', async () => {
    const { status } = await post({ type: 'return', reasonCategory: 'changed mind', description: null });
    expect(status).toBe(201);
  });

  it('reports a missing photo and other field errors together', async () => {
    const { status, body } = await post({ model: '' }, null);
    expect(status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.fields.photo).toBe('Dodaj zdjęcie');
    expect(body.error.fields.model).toBe('Podaj nazwę modelu');
  });

  it('rejects a file above the limit with 413', async () => {
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' });
    const { status, body } = await post({}, big);
    expect(status).toBe(413);
    expect(body.error).toEqual({ code: 'FILE_TOO_LARGE', message: 'Plik przekracza limit 10 MB' });
  });

  it('rejects a text file with 415', async () => {
    const txt = new File(['to nie jest zdjęcie'], 'notes.png', { type: 'image/png' });
    const { status, body } = await post({}, txt);
    expect(status).toBe(415);
    expect(body.error).toEqual({ code: 'UNSUPPORTED_IMAGE', message: 'Dozwolone formaty: JPEG, PNG, WebP' });
  });

  it('records mismatch warnings when the form differs from the order product', async () => {
    const { status, body } = await post({ category: 'laptop', model: 'Nexon X15', purchaseDate: '2024-01-01' });
    expect(status).toBe(201);
    expect(body.orderWarnings).toEqual([
      { field: 'category', formValue: 'laptop', orderValue: 'smartphone' },
      { field: 'model', formValue: 'Nexon X15', orderValue: 'Pixelon Edge 27' },
      { field: 'purchaseDate', formValue: '2024-01-01', orderValue: '2024-07-12' },
    ]);
    expect(getCase(db, body.caseId)).toMatchObject({ effectivePurchaseDate: '2024-07-12', formPurchaseDate: '2024-01-01', productId: 37 });
  });

  it('compares the model case-insensitively and trimmed (no warning)', async () => {
    const { body } = await post({ model: '  pixelon edge 27 ' });
    expect(body.orderWarnings).toEqual([]);
  });

  it('resolves the product by name when no order number is given', async () => {
    const { status, body } = await post({ orderNumber: null, category: 'laptop', model: 'nexon x15' });
    expect(status).toBe(201);
    expect(getCase(db, body.caseId)).toMatchObject({ orderState: 'not_provided', productId: 1, customerId: null, orderNumberInput: null });
    expect(body.ruleResults.derived.productCard).not.toBe('product_unknown');
    expect(body.panelWarning).toBeNull();
  });

  it('treats an unknown model without an order as product_unknown', async () => {
    const { body } = await post({ orderNumber: null, model: 'Nieistniejący Model 9000' });
    expect(body.ruleResults.derived.productCard).toBe('product_unknown');
  });

  it('applies hard rule R6 to a cancelled order', async () => {
    const orderId = (
      db
        .prepare(
          "SELECT o.id FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.status = 'cancelled' GROUP BY o.id HAVING COUNT(DISTINCT oi.product_id) = 1 ORDER BY o.id LIMIT 1",
        )
        .get() as { id: number }
    ).id;
    const { status, body } = await post({ orderNumber: String(orderId) });
    expect(status).toBe(201);
    expect(body.ruleResults.items.find((i: Json) => i.ruleId === 'ORDER')).toMatchObject({ status: 'fail', code: 'verified_not_completed' });
    const outcome = getLatestPolicyOutcome(db, body.caseId)!.outcome;
    expect(outcome).toMatchObject({ decision: 'reject', hard: true });
    expect(outcome.appliedRuleIds).toContain('R6');
  });

  it('leaves the sample tables unchanged (AC-48)', () => {
    expect(sampleTableCounts(db)).toEqual(before);
  });
});
