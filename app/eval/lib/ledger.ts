// Reads the model ledger written by recordModelCall (one JSON line per real model call).
import { existsSync, readFileSync } from 'node:fs';

export interface LedgerEntry {
  kind: string;
  requestId: string;
  model: string;
  costUsd?: number;
  durationMs?: number;
  at?: string;
}

export function readLedger(file: string): LedgerEntry[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => JSON.parse(l) as LedgerEntry);
}

export const totalCost = (entries: LedgerEntry[]): number => entries.reduce((sum, e) => sum + (e.costUsd ?? 0), 0);
