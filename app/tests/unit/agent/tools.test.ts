import type { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAgentTools, lookupCustomerHistory } from '@/server/agent/tools';
import type { Db } from '@/server/db/repositories/shared';
import { freshDb } from '../../helpers/db';

let db: DatabaseSync;
beforeAll(() => {
  db = freshDb();
});
afterAll(() => db.close());

const callOptions = { toolCallId: 't1', messages: [], context: {} };

describe('lookupCustomerHistory', () => {
  it('a case without a customer gets an empty history and never queries the database', () => {
    const never = new Proxy({}, { get: () => { throw new Error('db must not be touched'); } }) as unknown as Db;
    expect(lookupCustomerHistory(never, null)).toEqual({ count: 0, entries: [] });
  });

  it('returns at most 20 entries of the case customer, with the total count', () => {
    const history = lookupCustomerHistory(db, 1);
    expect(history.count).toBeGreaterThanOrEqual(history.entries.length);
    expect(history.entries.length).toBeLessThanOrEqual(20);
  });
});

describe('read-only tools', () => {
  const tools = () => createAgentTools({ db, caseId: 1, customerId: null, messageId: 'a1', prepared: [], onProposal: vi.fn() });

  it('lookup_order finds an order and reports a missing one without throwing', async () => {
    const t = tools();
    const found = await t.lookup_order.execute({ orderId: 1 }, callOptions);
    expect(found).toMatchObject({ found: true, order: { id: 1 } });
    expect(await t.lookup_order.execute({ orderId: 987654 }, callOptions)).toEqual({ found: false });
  });

  it('lookup_customer_history uses only the case customer (none -> empty)', async () => {
    expect(await tools().lookup_customer_history.execute({}, callOptions)).toEqual({ count: 0, entries: [] });
  });

  it('search_product_cards returns at most 3 sections with file, heading and text', async () => {
    const result = (await tools().search_product_cards.execute({ query: 'bateria Nexon X15' }, callOptions)) as { sections: unknown[] };
    expect(result.sections.length).toBeGreaterThan(0);
    expect(result.sections.length).toBeLessThanOrEqual(3);
    expect(Object.keys(result.sections[0] as object).sort()).toEqual(['file', 'heading', 'text']);
  });
});
