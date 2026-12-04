import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it } from 'vitest';
import { resolveSampleLoaderPath, setupDatabase } from '@/server/db/migrate';
import { createCase } from '@/server/db/repositories/cases';
import { openDb } from '@/server/db/connection';
import { getTemplateDbPath } from '../../setup/template-db';
import { sampleCaseRecord, sampleRuleEvaluation, samplePolicyOutcome } from '../../helpers/db';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hsd-setup-test-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const APP_TABLES = [
  'app_schema_migrations',
  'app_cases',
  'app_case_steps',
  'app_image_analyses',
  'app_rule_evaluations',
  'app_jev_runs',
  'app_policy_outcomes',
  'app_messages',
  'app_proposals',
  'app_final_decisions',
];
const COUNTS = { products: 60, customers: 800, orders: 5042, order_items: 6880, complaints: 435 };

function counts(db: DatabaseSync) {
  return Object.fromEntries(
    Object.keys(COUNTS).map((t) => [t, (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n]),
  );
}

describe('setupDatabase', () => {
  const dbPath = path.join(tmp, 'fresh', 'lab.db');

  function readMigrations() {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const rows = db.prepare('SELECT version, name, applied_at FROM app_schema_migrations ORDER BY version').all();
    db.close();
    return rows;
  }

  it('fresh setup: sample counts 60/800/5042/6880/435 and all app tables exist', () => {
    const result = setupDatabase({ databasePath: dbPath, loaderPath: resolveSampleLoaderPath(), log: () => {} });
    expect(result.loaderRan).toBe(true);
    expect(result.counts).toEqual(COUNTS);
    expect(result.version).toBeGreaterThanOrEqual(1);
    const db = new DatabaseSync(dbPath, { readOnly: true });
    expect(counts(db)).toEqual(COUNTS);
    const names = (db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view')").all() as { name: string }[]).map(
      (r) => r.name,
    );
    for (const t of [...APP_TABLES, 'app_v_current_proposal']) expect(names).toContain(t);
    db.close();
  });

  it('re-run keeps a case and does not run the loader (even if the loader path is missing)', () => {
    const db = openDb(dbPath);
    const { id } = createCase(db, sampleCaseRecord(), sampleRuleEvaluation(), samplePolicyOutcome);
    db.close();
    const before = readMigrations();
    const again = setupDatabase({ databasePath: dbPath, loaderPath: path.join(tmp, 'does-not-exist.mjs'), log: () => {} });
    expect(again.loaderRan).toBe(false);
    expect(readMigrations()).toEqual(before); // TAC-002-02
    const check = openDb(dbPath);
    expect((check.prepare('SELECT COUNT(*) AS n FROM app_cases WHERE id = ?').get(id) as { n: number }).n).toBe(1);
    check.close();
  });

  it('a missing loader on a missing database gives a clear error', () => {
    expect(() =>
      setupDatabase({ databasePath: path.join(tmp, 'x', 'new.db'), loaderPath: path.join(tmp, 'nope.mjs'), log: () => {} }),
    ).toThrow(/loader/i);
  });
});

describe('db:reset guard', () => {
  const run = (file: string, ...args: string[]) =>
    spawnSync(process.execPath, ['--import', 'tsx', 'scripts/db-reset.ts', ...args], {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: { ...process.env, DATABASE_PATH: file, OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY || 'placeholder-key' },
    });

  it('exits 1 without --yes and leaves the file untouched', () => {
    const file = path.join(tmp, 'guard.db');
    fs.writeFileSync(file, 'precious');
    const res = run(file);
    expect(res.status).toBe(1);
    expect(fs.readFileSync(file, 'utf8')).toBe('precious');
    expect(res.stdout + res.stderr).toContain('--yes');
  });

  it('with --yes it recreates the database', () => {
    const file = path.join(tmp, 'reset', 'reset.db');
    setupDatabase({ databasePath: file, loaderPath: resolveSampleLoaderPath(), log: () => {} });
    const db = openDb(file);
    createCase(db, sampleCaseRecord(), sampleRuleEvaluation(), samplePolicyOutcome);
    db.close();
    const res = run(file, '--yes');
    expect(res.status, res.stdout + res.stderr).toBe(0);
    const check = new DatabaseSync(file, { readOnly: true });
    expect((check.prepare('SELECT COUNT(*) AS n FROM app_cases').get() as { n: number }).n).toBe(0);
    expect(counts(check)).toEqual(COUNTS);
    check.close();
  });
});

describe('template database', () => {
  it('lives in the temp dir, never in app/data', () => {
    const p = getTemplateDbPath();
    expect(path.dirname(p)).toBe(os.tmpdir());
    expect(path.basename(p)).toBe(`hsd-template-${process.pid}.db`);
  });
});
