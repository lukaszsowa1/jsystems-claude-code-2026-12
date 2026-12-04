// SQLite connection management (ADR-002 section 3.2): one read-write handle per process on globalThis.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getConfig } from '@/server/config';
import { migrate } from './migrate';

export const SAMPLE_TABLES = ['products', 'customers', 'orders', 'order_items', 'complaints'] as const;
export const MISSING_SAMPLE_DATA_MESSAGE = 'Brak danych przykładowych — uruchom npm run db:setup';

export class DbError extends Error {
  constructor(
    public readonly code: 'CASE_CLOSED' | 'DB_CONSTRAINT' | 'NO_SAMPLE_DATA' | 'NOT_FOUND',
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'DbError';
  }
}

declare global {
  var __hsdDb: DatabaseSync | undefined;
}

/** Opens a read-write connection with the standard pragmas. Not cached (tests, scripts). */
export function openDb(databasePath: string): DatabaseSync {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA synchronous = NORMAL');
  return db;
}

export function hasSampleTables(db: DatabaseSync): boolean {
  const rows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
  const names = new Set(rows.map((r) => r.name));
  return SAMPLE_TABLES.every((t) => names.has(t));
}

/** Default DB path: DATABASE_PATH through the validated config, falling back to ./data/lab.db. */
export function resolveDatabasePath(): string {
  try {
    return getConfig().databasePath;
  } catch {
    return path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DATABASE_PATH?.trim() || './data/lab.db');
  }
}

export function getDb(databasePath: string = resolveDatabasePath()): DatabaseSync {
  if (globalThis.__hsdDb?.isOpen) return globalThis.__hsdDb;
  if (!fs.existsSync(/* turbopackIgnore: true */ databasePath)) throw new DbError('NO_SAMPLE_DATA', MISSING_SAMPLE_DATA_MESSAGE);
  const db = openDb(databasePath);
  try {
    if (!hasSampleTables(db)) throw new DbError('NO_SAMPLE_DATA', MISSING_SAMPLE_DATA_MESSAGE);
    migrate(db);
  } catch (e) {
    db.close();
    throw e;
  }
  globalThis.__hsdDb = db;
  return db;
}

/** BEGIN IMMEDIATE ... COMMIT, ROLLBACK on error. Never run model calls inside. */
export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  if (db.isTransaction) return fn(); // already inside a transaction: join it
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw e;
  }
}
