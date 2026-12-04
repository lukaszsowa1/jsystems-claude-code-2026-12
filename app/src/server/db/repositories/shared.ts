import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import { DbError } from '../connection';

export type Db = DatabaseSync;
export type Row = Record<string, unknown>;

export const nowIso = (): string => new Date().toISOString();

export const toJson = (value: unknown): string => JSON.stringify(value);

/** Parses a JSON column and validates it with the domain schema. */
export function parseJson<S extends z.ZodType>(schema: S, text: unknown): z.infer<S> {
  return schema.parse(JSON.parse(String(text)));
}

export function parseJsonOrNull<S extends z.ZodType>(schema: S, text: unknown): z.infer<S> | null {
  return text === null || text === undefined ? null : parseJson(schema, text);
}

/** Next version number of an append-only per-case table. `table` is always a literal from this module. */
export function nextVersion(db: Db, table: 'app_rule_evaluations' | 'app_jev_runs' | 'app_policy_outcomes' | 'app_proposals', caseId: number): number {
  const row = db.prepare(`SELECT COALESCE(MAX(version), 0) + 1 AS v FROM ${table} WHERE case_id = ?`).get(caseId) as { v: number };
  return row.v;
}

/** Maps SQLite constraint errors to DbError('DB_CONSTRAINT'). */
export function asDbError(e: unknown): unknown {
  const err = e as { code?: string; errcode?: number; message?: string };
  if (err?.code === 'ERR_SQLITE_ERROR' && /constraint/i.test(err.message ?? '')) return new DbError('DB_CONSTRAINT', err.message);
  return e;
}
