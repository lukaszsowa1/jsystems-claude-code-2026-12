import { PolicyOutcomeSchema, type PolicyOutcome } from '@/domain/types';
import { withTransaction } from '../connection';
import { asDbError, nextVersion, nowIso, parseJson, toJson, type Db, type Row } from './shared';

export interface PolicyOutcomeRecord {
  id: number;
  caseId: number;
  version: number;
  ruleEvaluationId: number;
  jevRunId: number | null;
  outcome: PolicyOutcome;
  createdAt: string;
}

export function insertPolicyOutcome(
  db: Db,
  caseId: number,
  input: { ruleEvaluationId: number; jevRunId: number | null; outcome: PolicyOutcome },
): { id: number; version: number } {
  try {
    return withTransaction(db, () => {
      const version = nextVersion(db, 'app_policy_outcomes', caseId);
      const res = db
        .prepare('INSERT INTO app_policy_outcomes (case_id, version, rule_evaluation_id, jev_run_id, outcome, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(caseId, version, input.ruleEvaluationId, input.jevRunId, toJson(input.outcome), nowIso());
      return { id: Number(res.lastInsertRowid), version };
    });
  } catch (e) {
    throw asDbError(e);
  }
}

function toRecord(r: Row): PolicyOutcomeRecord {
  return {
    id: r.id as number,
    caseId: r.case_id as number,
    version: r.version as number,
    ruleEvaluationId: r.rule_evaluation_id as number,
    jevRunId: r.jev_run_id as number | null,
    outcome: parseJson(PolicyOutcomeSchema, r.outcome),
    createdAt: r.created_at as string,
  };
}

export function getLatestPolicyOutcome(db: Db, caseId: number): PolicyOutcomeRecord | null {
  const r = db.prepare('SELECT * FROM app_policy_outcomes WHERE case_id = ? ORDER BY version DESC LIMIT 1').get(caseId) as Row | undefined;
  return r ? toRecord(r) : null;
}

export function listPolicyOutcomes(db: Db, caseId: number): PolicyOutcomeRecord[] {
  return (db.prepare('SELECT * FROM app_policy_outcomes WHERE case_id = ? ORDER BY version').all(caseId) as Row[]).map(toRecord);
}
