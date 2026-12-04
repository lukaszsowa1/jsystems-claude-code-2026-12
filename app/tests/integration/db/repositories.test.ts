import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ImageAnalysisComplaint } from '@/domain/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DbError, getDb, openDb, withTransaction } from '@/server/db/connection';
import { createCase, getCase, getCaseImage, listCases, updateFacts } from '@/server/db/repositories/cases';
import { getSteps, setStep } from '@/server/db/repositories/steps';
import { getLatestJevRun, insertJevRun, listJevRuns } from '@/server/db/repositories/jevRuns';
import { insertProposal, getLatestProposal, listProposals } from '@/server/db/repositories/proposals';
import { appendMessages, listMessages } from '@/server/db/repositories/messages';
import { closeCase, getFinalDecision } from '@/server/db/repositories/decisions';
import { getLatestRuleEvaluation, insertRuleEvaluation, listRuleEvaluations } from '@/server/db/repositories/ruleEvaluations';
import { getLatestPolicyOutcome, insertPolicyOutcome } from '@/server/db/repositories/policyOutcomes';
import { insertImageAnalysis, getLatestImageAnalysis, listImageAnalyses } from '@/server/db/repositories/analyses';
import {
  freshDb,
  sampleCaseRecord,
  sampleFacts,
  samplePolicyOutcome,
  sampleResults,
  sampleRuleEvaluation,
} from '../../helpers/db';
import { getTemplateDbPath } from '../../setup/template-db';

let db: DatabaseSync;
beforeAll(() => {
  db = freshDb();
});
afterAll(() => db.close());

const newCase = (overrides = {}) => createCase(db, sampleCaseRecord(overrides), sampleRuleEvaluation(), samplePolicyOutcome);

const judgments = [
  { key: 'known_issue_match', asked: true, value: true, probability: 0.9, distribution: null, confidence: 0.9, threshold: 0.8, belowThreshold: false },
  { key: 'user_caused_damage', asked: true, value: false, probability: 0.1, distribution: null, confidence: 0.9, threshold: 0.8, belowThreshold: false },
  { key: 'recommended_decision', asked: true, value: 'accept', probability: 0.85, distribution: { accept: 0.85, reject: 0.15 }, confidence: 0.85, threshold: 0.8, belowThreshold: false },
  { key: 'next_step', asked: true, value: 'decide_automatically', probability: 0.9, distribution: null, confidence: 0.9, threshold: 0.8, belowThreshold: false },
] as const;
const jevInput = () => ({
  modelRequested: 'typesafe/jev-1.13',
  modelSnapshot: 'jev-1.13-2026',
  requestId: 'req-1',
  state: { imageSha256: 'abc' },
  rawAnswers: { a: 1 },
  judgments: [...judgments],
  thresholds: { known_issue_match: 0.8, user_caused_damage: 0.8, recommended_decision: 0.8, next_step: 0.8 },
  costUsd: 0.01,
});

describe('connection', () => {
  it('has foreign_keys=1 and journal_mode=wal (TAC-002-04)', () => {
    expect((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys).toBe(1);
    expect((db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode).toBe('wal');
  });

  it('getDb caches on globalThis, runs migrations and refuses a missing or sample-less database', () => {
    const g = globalThis as { __hsdDb?: DatabaseSync };
    const saved = g.__hsdDb;
    delete g.__hsdDb;
    try {
      expect(() => getDb(path.join(os.tmpdir(), 'hsd-no-such-dir', 'none.db'))).toThrow('Brak danych przykładowych — uruchom npm run db:setup');
      const empty = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hsd-empty-')), 'empty.db');
      expect(() => getDb(empty)).toThrow('Brak danych przykładowych');
      expect(g.__hsdDb).toBeUndefined();
      const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hsd-getdb-')), 'c.db');
      fs.copyFileSync(getTemplateDbPath(), copy);
      const a = getDb(copy);
      expect(getDb(copy)).toBe(a);
      expect(g.__hsdDb).toBe(a);
      a.close();
    } finally {
      g.__hsdDb = saved;
    }
  });
});

describe('transactions', () => {
  it('withTransaction rolls back on error', () => {
    expect(() =>
      withTransaction(db, () => {
        db.prepare("INSERT INTO app_schema_migrations(version, name, applied_at) VALUES (900, 'x', 'now')").run();
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(db.prepare('SELECT 1 FROM app_schema_migrations WHERE version = 900').get()).toBeUndefined();
  });

  it('createCase leaves no partial rows when it fails after inserting app_cases', () => {
    const before = (db.prepare('SELECT COUNT(*) AS n FROM app_cases').get() as { n: number }).n;
    const bad = { ...sampleRuleEvaluation(), facts: { ...sampleFacts, orderId: BigInt(1) as unknown as number } };
    expect(() => createCase(db, sampleCaseRecord(), bad, samplePolicyOutcome)).toThrow();
    for (const t of ['app_cases', 'app_case_steps', 'app_rule_evaluations', 'app_policy_outcomes']) {
      const n = (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
      if (t === 'app_cases') expect(n).toBe(before);
    }
    expect((db.prepare('SELECT COUNT(*) AS n FROM app_case_steps WHERE case_id NOT IN (SELECT id FROM app_cases)').get() as { n: number }).n).toBe(0);
  });
});

describe('cases', () => {
  it('createCase stores case, 3 pending steps, rule evaluation v1 and policy outcome v1', () => {
    const { id, caseNumber } = newCase();
    expect(caseNumber).toBe(`HSD-${String(id).padStart(6, '0')}`);
    const c = getCase(db, id)!;
    expect(c.status).toBe('open');
    expect(c.type).toBe('complaint');
    expect(c.orderState).toBe('verified_completed');
    expect(c.configSnapshot).toEqual({ businessDate: '2026-07-01' });
    expect(getSteps(db, id).map((s) => [s.step, s.status, s.attempts])).toEqual([
      ['image_analysis', 'pending', 0],
      ['jev', 'pending', 0],
      ['agent', 'pending', 0],
    ]);
    expect(getLatestRuleEvaluation(db, id)!.version).toBe(1);
    expect(getLatestRuleEvaluation(db, id)!.results).toEqual(sampleResults);
    const po = getLatestPolicyOutcome(db, id)!;
    expect(po.version).toBe(1);
    expect(po.outcome).toEqual(samplePolicyOutcome);
    expect(getCaseImage(db, id)!.jpeg.length).toBe(4);
    expect(getCase(db, 999999)).toBeNull();
  });

  it('listCases: 50 per page, newest first, status filter, current proposal and final decision', () => {
    const d = freshDb();
    const ids: number[] = [];
    for (let i = 0; i < 52; i++) ids.push(createCase(d, sampleCaseRecord(), sampleRuleEvaluation(), samplePolicyOutcome).id);
    const p1 = listCases(d, { page: 1 });
    expect(p1.total).toBe(52);
    expect(p1.rows).toHaveLength(50);
    expect(p1.rows[0].id).toBe(ids[51]);
    expect(listCases(d, { page: 2 }).rows.map((r) => r.id)).toEqual([ids[1], ids[0]]);
    const po = getLatestPolicyOutcome(d, ids[0])!;
    insertProposal(d, ids[0], {
      policyOutcomeId: po.id, decision: 'accept', outcome: 'refund', citedRuleIds: ['R1'], knownIssueId: null,
      routing: 'ready', routingReasons: [], conflict: null, customerInfoNeeded: null, source: 'agent', messageId: null,
    });
    closeCase(d, ids[0], { decision: 'accept', source: 'ai', proposalId: getLatestProposal(d, ids[0])!.id, overrideReason: null });
    expect(listCases(d, { status: 'closed', page: 1 }).total).toBe(1);
    expect(listCases(d, { status: 'open', page: 1 }).total).toBe(51);
    const row = listCases(d, { status: 'closed', page: 1 }).rows[0];
    expect(row).toMatchObject({ caseNumber: `HSD-${String(ids[0]).padStart(6, '0')}`, type: 'complaint', status: 'closed', productName: 'Nexon X15' });
    expect(row.proposal).toMatchObject({ decision: 'accept', routing: 'ready', version: 1 });
    expect(row.finalDecision).toMatchObject({ decision: 'accept', source: 'ai' });
    expect(listCases(d, { page: 1 }).rows.at(-1)!.proposal).toBeNull();
    d.close();
  });

  it('updateFacts updates whitelisted columns and updated_at', () => {
    const { id } = newCase();
    updateFacts(db, id, { orderState: 'not_found', orderId: null, formModel: "O'Brien \"X\"" });
    const c = getCase(db, id)!;
    expect(c.orderState).toBe('not_found');
    expect(c.orderId).toBeNull();
    expect(c.formModel).toBe("O'Brien \"X\"");
  });

  it('stores quote characters in free text unchanged (TAC-002-03)', () => {
    const text = `it's "quoted"; DROP TABLE app_cases; --`;
    const { id } = newCase({ description: text });
    expect(getCase(db, id)!.description).toBe(text);
  });
});

describe('steps', () => {
  it('setStep upserts, counts attempts and keeps the error', () => {
    const { id } = newCase();
    setStep(db, id, 'jev', { status: 'running' });
    setStep(db, id, 'jev', { status: 'failed', errorCode: 'TIMEOUT', errorMessage: 'za długo' });
    const jev = getSteps(db, id).find((s) => s.step === 'jev')!;
    expect(jev).toMatchObject({ status: 'failed', attempts: 1, lastErrorCode: 'TIMEOUT', lastErrorMessage: 'za długo' });
    setStep(db, id, 'jev', { status: 'running' });
    setStep(db, id, 'jev', { status: 'done' });
    const again = getSteps(db, id).find((s) => s.step === 'jev')!;
    expect(again).toMatchObject({ status: 'done', attempts: 2, lastErrorCode: null });
  });
});

describe('append-only versions', () => {
  it('two Jev runs give versions 1 and 2 and the latest is returned', () => {
    const { id } = newCase();
    expect(insertJevRun(db, id, jevInput())).toBe(1);
    expect(insertJevRun(db, id, { ...jevInput(), requestId: 'req-2' })).toBe(2);
    expect(getLatestJevRun(db, id)!.version).toBe(2);
    expect(getLatestJevRun(db, id)!.requestId).toBe('req-2');
    expect(listJevRuns(db, id).map((r) => r.version)).toEqual([1, 2]);
    expect(getLatestJevRun(db, id)!.judgments).toHaveLength(4);
  });

  it('rule evaluations, policy outcomes and proposals version independently per case', () => {
    const { id } = newCase();
    const other = newCase();
    expect(insertRuleEvaluation(db, id, { ...sampleRuleEvaluation(), trigger: 'facts_changed' })).toBe(2);
    expect(listRuleEvaluations(db, id).map((r) => r.trigger)).toEqual(['created', 'facts_changed']);
    const re = getLatestRuleEvaluation(db, id)!;
    const jevVersion = insertJevRun(db, id, jevInput());
    const jevId = (db.prepare('SELECT id FROM app_jev_runs WHERE case_id = ? AND version = ?').get(id, jevVersion) as { id: number }).id;
    const po = insertPolicyOutcome(db, id, { ruleEvaluationId: re.id, jevRunId: jevId, outcome: samplePolicyOutcome });
    expect(po.version).toBe(2);
    const base = {
      policyOutcomeId: po.id, decision: 'accept' as const, outcome: 'refund' as const, citedRuleIds: ['R1' as const],
      knownIssueId: null, routing: 'ready' as const, routingReasons: [], conflict: null, customerInfoNeeded: null,
      source: 'agent' as const, messageId: null,
    };
    expect(insertProposal(db, id, base)).toBe(1);
    expect(insertProposal(db, id, { ...base, decision: 'reject' })).toBe(2);
    expect(getLatestProposal(db, id)).toMatchObject({ version: 2, decision: 'reject', isRevision: true });
    expect(listProposals(db, id).map((p) => p.version)).toEqual([1, 2]);
    expect(getLatestProposal(db, other.id)).toBeNull();
    const view = db.prepare('SELECT version FROM app_v_current_proposal WHERE case_id = ?').all(id) as { version: number }[];
    expect(view).toEqual([{ version: 2 }]);
  });

  it('image analyses are validated and kept as versions', () => {
    const { id } = newCase();
    const result: ImageAnalysisComplaint = {
      deviceVisible: true, deviceMatchesCategory: 'yes', damageVisible: false, damageTypes: [], damageLocation: '',
      likelyCause: 'unknown', showsReportedProblem: 'no', observations: 'ok', assessmentConfidence: 'high',
    };
    insertImageAnalysis(db, id, { kind: 'complaint', result }, 'model/x');
    insertImageAnalysis(db, id, { kind: 'complaint', result: { ...result, observations: 'retry' } }, 'model/x');
    expect(listImageAnalyses(db, id)).toHaveLength(2);
    expect(getLatestImageAnalysis(db, id)).toMatchObject({ kind: 'complaint', modelId: 'model/x', result: { observations: 'retry' } });
  });

  it('JSON columns are validated with Zod on read', () => {
    const { id } = newCase();
    db.prepare('UPDATE app_rule_evaluations SET results = ? WHERE case_id = ?').run('{"nope":1}', id);
    expect(() => getLatestRuleEvaluation(db, id)).toThrow();
  });
});

describe('messages', () => {
  it('appending the same message id twice stores one row; order follows seq', () => {
    const { id } = newCase();
    const m = { id: 'msg-1', role: 'user' as const, parts: [{ type: 'text', text: "cześć 'x'" }] };
    appendMessages(db, id, [m]);
    appendMessages(db, id, [m, { id: 'msg-2', role: 'assistant', parts: [{ type: 'text', text: 'ok' }] }]);
    const list = listMessages(db, id);
    expect(list.map((x) => x.id)).toEqual(['msg-1', 'msg-2']);
    expect(list.map((x) => x.seq)).toEqual([1, 2]);
    expect(list[0].parts).toEqual(m.parts);
  });
});

describe('final decision', () => {
  it('close twice: second throws CASE_CLOSED', () => {
    const { id } = newCase();
    closeCase(db, id, { decision: 'accept', source: 'ai', proposalId: null, overrideReason: null });
    expect(getCase(db, id)!.status).toBe('closed');
    expect(getFinalDecision(db, id)).toMatchObject({ decision: 'accept', source: 'ai' });
    try {
      closeCase(db, id, { decision: 'reject', source: 'human', proposalId: null, overrideReason: 'jakiś powód zmiany' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(DbError);
      expect((e as DbError).code).toBe('CASE_CLOSED');
    }
  });

  it('a human decision without a reason fails the CHECK and leaves the case open', () => {
    const { id } = newCase();
    expect(() => closeCase(db, id, { decision: 'reject', source: 'human', proposalId: null, overrideReason: null })).toThrow();
    expect(getCase(db, id)!.status).toBe('open');
    expect(getFinalDecision(db, id)).toBeNull();
  });
});

describe('sample data stays read-only (TAC-002-01)', () => {
  it('sample-table counts on this database are unchanged after all repository tests', () => {
    const counts = ['products', 'customers', 'orders', 'order_items', 'complaints'].map(
      (t) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n,
    );
    expect(counts).toEqual([60, 800, 5042, 6880, 435]);
  });

  it('the shared template is untouched', () => {
    const t = openDb(getTemplateDbPath());
    const counts = ['products', 'customers', 'orders', 'order_items', 'complaints'].map(
      (n) => (t.prepare(`SELECT COUNT(*) AS n FROM ${n}`).get() as { n: number }).n,
    );
    expect(counts).toEqual([60, 800, 5042, 6880, 435]);
    expect((t.prepare('SELECT COUNT(*) AS n FROM app_cases').get() as { n: number }).n).toBe(0);
    t.close();
  });
});
