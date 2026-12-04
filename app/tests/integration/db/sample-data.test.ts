import type { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  findProductByName,
  getCustomerHistory,
  getOrder,
  getProduct,
  listCategories,
} from '@/server/db/repositories/sampleData';
import { createCase } from '@/server/db/repositories/cases';
import { closeCase } from '@/server/db/repositories/decisions';
import { freshDb, samplePolicyOutcome, sampleCaseRecord, sampleRuleEvaluation } from '../../helpers/db';

let db: DatabaseSync;
beforeAll(() => {
  db = freshDb();
});
afterAll(() => db.close());

describe('getOrder', () => {
  it('order 1: date 2024-07-12, completed, items with product names', () => {
    const o = getOrder(db, 1)!;
    expect(o.orderDate).toBe('2024-07-12');
    expect(o.status).toBe('completed');
    expect(o.items.length).toBeGreaterThan(0);
    for (const i of o.items) expect(i.productName.length).toBeGreaterThan(0);
    expect(o.customerName.length).toBeGreaterThan(0);
  });

  it('returns a cancelled order', () => {
    const row = db.prepare("SELECT id FROM orders WHERE status = 'cancelled' LIMIT 1").get() as { id: number };
    expect(getOrder(db, row.id)!.status).toBe('cancelled');
  });

  it('returns an order with 3 products', () => {
    const row = db
      .prepare('SELECT order_id AS id FROM order_items GROUP BY order_id HAVING COUNT(DISTINCT product_id) = 3 LIMIT 1')
      .get() as { id: number };
    expect(new Set(getOrder(db, row.id)!.items.map((i) => i.productId)).size).toBe(3);
  });

  it('unknown id 999999 gives null', () => {
    expect(getOrder(db, 999999)).toBeNull();
  });
});

describe('products', () => {
  it('matches case-insensitively with trimming within the category', () => {
    expect(findProductByName(db, 'laptop', ' nexon x15 ')!.id).toBe(1);
    expect(findProductByName(db, 'LAPTOP', 'Nexon X15')!.id).toBe(1);
  });

  it('is an exact match: "Nexon X15 Creator" does not match "Nexon X15"', () => {
    expect(findProductByName(db, 'laptop', 'Nexon X15 Creator')!.id).not.toBe(1);
    expect(findProductByName(db, 'laptop', 'Nexon X15')!.name).toBe('Nexon X15');
    expect(findProductByName(db, 'laptop', 'Nexon X1')).toBeNull();
    expect(findProductByName(db, 'smartphone', 'Nexon X15')).toBeNull();
  });

  it('works with quote characters in inputs (TAC-002-03)', () => {
    expect(findProductByName(db, "lap'top", `x'; DROP TABLE products; --`)).toBeNull();
    expect(findProductByName(db, 'laptop', 'a"b')).toBeNull();
    expect((db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number }).n).toBe(60);
  });

  it('lists categories and gets a product', () => {
    const cats = listCategories(db);
    expect(cats).toContain('laptop');
    expect(cats.length).toBeGreaterThanOrEqual(7);
    expect(getProduct(db, 1)!.name).toBe('Nexon X15');
    expect(getProduct(db, 99999)).toBeNull();
  });
});

describe('getCustomerHistory', () => {
  it('merges sample complaints with closed app cases and excludes open ones', () => {
    const row = db
      .prepare(
        `SELECT o.customer_id AS id, COUNT(*) AS n FROM complaints c JOIN orders o ON o.id = c.order_id
         GROUP BY o.customer_id HAVING n >= 2 ORDER BY n DESC LIMIT 1`,
      )
      .get() as { id: number; n: number };
    const before = getCustomerHistory(db, row.id, 5);
    expect(before.count).toBe(row.n);
    expect(before.entries.length).toBe(Math.min(5, row.n));
    expect(before.entries.every((e) => e.source === 'historical')).toBe(true);

    const closed = createCase(db, sampleCaseRecord({ customerId: row.id }), sampleRuleEvaluation(), samplePolicyOutcome);
    createCase(db, sampleCaseRecord({ customerId: row.id }), sampleRuleEvaluation(), samplePolicyOutcome); // stays open
    closeCase(db, closed.id, { decision: 'reject', source: 'human', proposalId: null, overrideReason: 'Powód odrzucenia zgłoszenia' });

    const after = getCustomerHistory(db, row.id, 20);
    expect(after.count).toBe(row.n + 1);
    const app = after.entries.filter((e) => e.source === 'app');
    expect(app).toHaveLength(1);
    expect(app[0].decision).toBe('reject');
    // ADR-002 §4: sample `accepted`/`rejected`/`partial refund` are mapped to the app vocabulary in queries.
    for (const e of after.entries) expect(['accept', 'reject', 'partial_refund']).toContain(e.decision);
    expect(app[0].type).toBe('complaint');
    expect(app[0].reasonCategory).toBe('battery issue');
    expect(app[0].productName).toBe('Nexon X15');
    const dates = after.entries.map((e) => e.date);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(after.entries[0].source).toBe('app'); // closed today, newer than any sample row
    expect(getCustomerHistory(db, 999999, 5)).toEqual({ count: 0, entries: [] });
  });
});
