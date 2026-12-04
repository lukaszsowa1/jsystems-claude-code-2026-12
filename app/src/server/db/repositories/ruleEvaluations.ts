import { CaseFactsSchema, RuleResultsSchema, type CaseFacts, type RuleResults } from '@/domain/types';
import { asDbError, nextVersion, nowIso, parseJson, toJson, type Db, type Row } from './shared';
import { withTransaction } from '../connection';
import type { NewRuleEvaluation } from './cases';

export interface RuleEvaluationRecord {
  id: number;
  caseId: number;
  version: number;
  facts: CaseFacts;
  results: RuleResults;
  trigger: 'created' | 'facts_changed';
  createdAt: string;
}

/** Append-only; returns the new version number. */
export function insertRuleEvaluation(db: Db, caseId: number, ev: NewRuleEvaluation): number {
  try {
    return withTransaction(db, () => {
      const version = nextVersion(db, 'app_rule_evaluations', caseId);
      db.prepare('INSERT INTO app_rule_evaluations (case_id, version, facts, results, trigger, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        caseId, version, toJson(ev.facts), toJson(ev.results), ev.trigger, nowIso(),
      );
      return version;
    });
  } catch (e) {
    throw asDbError(e);
  }
}

function toRecord(r: Row): RuleEvaluationRecord {
  return {
    id: r.id as number,
    caseId: r.case_id as number,
    version: r.version as number,
    facts: parseJson(CaseFactsSchema, r.facts),
    results: parseJson(RuleResultsSchema, r.results),
    trigger: r.trigger as 'created' | 'facts_changed',
    createdAt: r.created_at as string,
  };
}

export function getLatestRuleEvaluation(db: Db, caseId: number): RuleEvaluationRecord | null {
  const r = db.prepare('SELECT * FROM app_rule_evaluations WHERE case_id = ? ORDER BY version DESC LIMIT 1').get(caseId) as Row | undefined;
  return r ? toRecord(r) : null;
}

export function listRuleEvaluations(db: Db, caseId: number): RuleEvaluationRecord[] {
  return (db.prepare('SELECT * FROM app_rule_evaluations WHERE case_id = ? ORDER BY version').all(caseId) as Row[]).map(toRecord);
}
