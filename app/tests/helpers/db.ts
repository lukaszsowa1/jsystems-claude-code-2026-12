import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openDb } from '@/server/db/connection';
import { getTemplateDbPath } from '../setup/template-db';

const created: string[] = [];
process.once('exit', () => {
  for (const file of created) for (const suffix of ['', '-wal', '-shm']) fs.rmSync(file + suffix, { force: true });
});

/** Copies the template DB to a unique temp file and opens it (read-write, pragmas applied). */
export function freshDb(): DatabaseSync {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hsd-db-'));
  const copy = path.join(dir, 'test.db');
  fs.copyFileSync(getTemplateDbPath(), copy);
  created.push(copy);
  return openDb(copy);
}

// ---- fixtures for repository tests (synthetic data) ----
import type { CaseFacts, PolicyOutcome, RuleResults } from '@/domain/types';
import type { NewCaseRecord, NewRuleEvaluation } from '@/server/db/repositories/cases';

export const sampleFacts: CaseFacts = {
  orderState: 'verified_completed',
  orderNumberInput: '1',
  orderId: 1,
  orderStatus: 'completed',
  orderDate: '2024-07-12',
  customerId: 1,
  customerName: 'Test Customer',
  productId: 1,
  productName: 'Nexon X15',
  productCategory: 'laptop',
  effectivePurchaseDate: '2024-07-12',
  orderWarnings: [],
  history: { count: 0, last: [] },
};

export const sampleResults: RuleResults = {
  businessDate: '2026-07-01',
  effectivePurchaseDate: '2024-07-12',
  items: [{ ruleId: 'ORDER', status: 'pass', code: 'verified_completed', value: null, labelPl: 'Zamówienie zweryfikowane' }],
  knownIssues: [],
  derived: {
    orderState: 'verified_completed',
    orderStatus: 'completed',
    daysSincePurchase: 719,
    returnWindow: 'closed',
    warranty: 'active',
    transportWindow: 'not_applicable',
    productCard: 'present',
  },
};

export const samplePolicyOutcome: PolicyOutcome = {
  decision: null,
  outcome: null,
  hard: false,
  appliedRuleIds: [],
  knownIssueId: null,
  routing: 'human',
  routingReasons: [{ code: 'NO_JEV', text: 'Brak wyniku Jev' }],
  usedJudgments: [],
  belowThreshold: [],
};

export function sampleRuleEvaluation(): NewRuleEvaluation {
  return { facts: sampleFacts, results: sampleResults, trigger: 'created' };
}

export function sampleCaseRecord(overrides: Partial<NewCaseRecord> = {}): NewCaseRecord {
  return {
    businessDate: '2026-07-01',
    type: 'complaint',
    reasonCategory: 'battery issue',
    orderNumberInput: '1',
    orderState: 'verified_completed',
    orderId: 1,
    productId: 1,
    customerId: 1,
    formCategory: 'laptop',
    formModel: 'Nexon X15',
    formPurchaseDate: '2024-07-12',
    effectivePurchaseDate: '2024-07-12',
    description: 'Bateria rozładowuje się po godzinie',
    image: { jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), originalType: 'jpeg', originalBytes: 4, width: 2, height: 2, bytes: 4 },
    configSnapshot: { businessDate: '2026-07-01' },
    ...overrides,
  };
}
