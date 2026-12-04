import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type ModelCallKind = 'vision' | 'agent' | 'jev' | 'analytics';

export interface ModelCallRecord {
  kind: ModelCallKind;
  requestId: string;
  model: string;
  costUsd?: number;
  durationMs?: number;
}

/**
 * Appends one JSON line per real model call to MODEL_LEDGER_FILE (set by
 * `npm test`). No-op when the variable is not set.
 */
export function recordModelCall(record: ModelCallRecord): void {
  const file = process.env.MODEL_LEDGER_FILE;
  if (!file) return;
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, JSON.stringify({ ...record, at: new Date().toISOString() }) + '\n');
}
