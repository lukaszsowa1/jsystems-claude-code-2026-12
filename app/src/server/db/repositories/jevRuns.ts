import { z } from 'zod';
import { JevJudgmentSchema, ThresholdsSchema, type JevJudgment, type Thresholds } from '@/domain/types';
import { withTransaction } from '../connection';
import { asDbError, nextVersion, nowIso, parseJson, toJson, type Db, type Row } from './shared';

export interface NewJevRun {
  modelRequested: string;
  modelSnapshot: string;
  requestId: string;
  /** Jev request state with the image replaced by its SHA-256. */
  state: unknown;
  rawAnswers: unknown;
  judgments: JevJudgment[];
  thresholds: Thresholds;
  costUsd: number | null;
}
export interface JevRunRecord extends NewJevRun {
  id: number;
  caseId: number;
  version: number;
  createdAt: string;
}

export function insertJevRun(db: Db, caseId: number, run: NewJevRun): number {
  try {
    return withTransaction(db, () => {
      const version = nextVersion(db, 'app_jev_runs', caseId);
      db.prepare(
        `INSERT INTO app_jev_runs (case_id, version, model_requested, model_snapshot, request_id, state, raw_answers, judgments, thresholds, cost_usd, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(caseId, version, run.modelRequested, run.modelSnapshot, run.requestId, toJson(run.state), toJson(run.rawAnswers), toJson(run.judgments), toJson(run.thresholds), run.costUsd, nowIso());
      return version;
    });
  } catch (e) {
    throw asDbError(e);
  }
}

function toRecord(r: Row): JevRunRecord {
  return {
    id: r.id as number,
    caseId: r.case_id as number,
    version: r.version as number,
    modelRequested: r.model_requested as string,
    modelSnapshot: r.model_snapshot as string,
    requestId: r.request_id as string,
    state: JSON.parse(r.state as string),
    rawAnswers: JSON.parse(r.raw_answers as string),
    judgments: parseJson(z.array(JevJudgmentSchema), r.judgments),
    thresholds: parseJson(ThresholdsSchema, r.thresholds),
    costUsd: r.cost_usd as number | null,
    createdAt: r.created_at as string,
  };
}

export function getLatestJevRun(db: Db, caseId: number): JevRunRecord | null {
  const r = db.prepare('SELECT * FROM app_jev_runs WHERE case_id = ? ORDER BY version DESC LIMIT 1').get(caseId) as Row | undefined;
  return r ? toRecord(r) : null;
}

export function listJevRuns(db: Db, caseId: number): JevRunRecord[] {
  return (db.prepare('SELECT * FROM app_jev_runs WHERE case_id = ? ORDER BY version').all(caseId) as Row[]).map(toRecord);
}
