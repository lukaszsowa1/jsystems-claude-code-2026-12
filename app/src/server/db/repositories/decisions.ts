import type { Decision } from '@/domain/types';
import { DbError, withTransaction } from '../connection';
import { asDbError, nowIso, type Db, type Row } from './shared';

export interface FinalDecisionRecord {
  decision: Decision;
  source: 'ai' | 'human';
  proposalId: number | null;
  overrideReason: string | null;
}
export type StoredFinalDecision = FinalDecisionRecord & { caseId: number; decidedAt: string };

/** Inserts the final decision and closes the case in one transaction. Already closed: DbError('CASE_CLOSED'). */
export function closeCase(db: Db, caseId: number, d: FinalDecisionRecord): void {
  try {
    withTransaction(db, () => {
      const c = db.prepare('SELECT status FROM app_cases WHERE id = ?').get(caseId) as { status: string } | undefined;
      if (!c) throw new DbError('NOT_FOUND', `Zgłoszenie ${caseId} nie istnieje`);
      if (c.status === 'closed') throw new DbError('CASE_CLOSED');
      const now = nowIso();
      db.prepare('INSERT INTO app_final_decisions (case_id, decision, decision_source, proposal_id, override_reason, decided_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        caseId, d.decision, d.source, d.proposalId, d.overrideReason, now,
      );
      db.prepare("UPDATE app_cases SET status = 'closed', updated_at = ? WHERE id = ?").run(now, caseId);
    });
  } catch (e) {
    throw asDbError(e);
  }
}

export function getFinalDecision(db: Db, caseId: number): StoredFinalDecision | null {
  const r = db.prepare('SELECT * FROM app_final_decisions WHERE case_id = ?').get(caseId) as Row | undefined;
  return r
    ? {
        caseId,
        decision: r.decision as Decision,
        source: r.decision_source as 'ai' | 'human',
        proposalId: r.proposal_id as number | null,
        overrideReason: r.override_reason as string | null,
        decidedAt: r.decided_at as string,
      }
    : null;
}
