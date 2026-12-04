import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findSampleTableViolations } from '@/server/db/migrate';

const SAMPLE = ['products', 'customers', 'orders', 'order_items', 'complaints'];

describe('migration scanner (ADR-002 section 3.3)', () => {
  it.each(SAMPLE.flatMap((t) => [t, t.toUpperCase()]))('rejects CREATE INDEX on %s', (table) => {
    expect(findSampleTableViolations(`CREATE INDEX app_x ON ${table}(id);`)).toHaveLength(1);
    expect(findSampleTableViolations(`create unique index if not exists x on "${table}" (id)`)).toHaveLength(1);
  });

  it.each(SAMPLE)('rejects ALTER/DROP/INSERT/UPDATE/DELETE/CREATE TABLE on %s in any case', (table) => {
    const T = table.toUpperCase();
    for (const sql of [
      `ALTER TABLE ${table} ADD COLUMN x TEXT`,
      `alter table ${T} add column x text`,
      `DROP TABLE ${table}`,
      `drop table if exists main.${T}`,
      `Insert Into ${table}(id) values (1)`,
      `UPDATE ${T} SET id = 1`,
      `DELETE FROM ${table}`,
      `CREATE TABLE ${T} (id INTEGER)`,
    ]) {
      expect(findSampleTableViolations(sql), sql).toHaveLength(1);
    }
  });

  it('finds the violation in a multi-statement script and ignores comments', () => {
    const sql = `-- CREATE INDEX x ON orders(id);\nCREATE TABLE app_a (id INTEGER);\n/* DROP TABLE products */\nCREATE INDEX i ON Complaints(order_id);`;
    expect(findSampleTableViolations(sql)).toHaveLength(1);
  });

  it('allows app objects that merely reference sample tables', () => {
    const sql = `CREATE TABLE app_cases (id INTEGER PRIMARY KEY, order_id INTEGER REFERENCES orders(id), p INTEGER REFERENCES products(id));
CREATE VIEW app_v AS SELECT c.id FROM app_cases c JOIN orders o ON o.id = c.order_id;`;
    expect(findSampleTableViolations(sql)).toEqual([]);
  });

  it('the real migration files are clean', () => {
    const dir = path.resolve('src/server/db/migrations');
    const files = fs.readdirSync(dir).filter((f) => /^\d{3}-.*\.sql$/.test(f));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(findSampleTableViolations(fs.readFileSync(path.join(dir, f), 'utf8')), f).toEqual([]);
  });
});
