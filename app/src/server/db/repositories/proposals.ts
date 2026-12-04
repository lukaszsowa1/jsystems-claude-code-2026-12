import { z } from 'zod';
import { PolicyRuleIdSchema, ProposalRecordSchema, RoutingReasonSchema, type ProposalRecord } from '@/domain/types';
import { withTransaction } from '../connection';
import { asDbError, nextVersion, nowIso, parseJson, parseJsonOrNull, toJson, type Db, type Row } from './shared';

export type NewProposal = Omit<ProposalRecord, 'version' | 'isRevision'> & { policyOutcomeId: number };
export type StoredProposal = ProposalRecord & { id: number; caseId: number; policyOutcomeId: number; createdAt: string };

/** Append-only; returns the new version (max + 1 per case). */
export function insertProposal(db: Db, caseId: number, p: NewProposal): number {
  try {
    return withTransaction(db, () => {
      const version = nextVersion(db, 'app_proposals', caseId);
      db.prepare(
        `INSERT INTO app_proposals (case_id, version, policy_outcome_id, decision, outcome, cited_rule_ids, known_issue_id, routing,
           routing_reasons, conflict, customer_info_needed, source, message_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        caseId, version, p.policyOutcomeId, p.decision, p.outcome, toJson(p.citedRuleIds), p.knownIssueId, p.routing,
        toJson(p.routingReasons), p.conflict, p.customerInfoNeeded === null ? null : toJson(p.customerInfoNeeded), p.source,
        p.messageId, nowIso(),
      );
      return version;
    });
  } catch (e) {
    throw asDbError(e);
  }
}

function toRecord(r: Row): StoredProposal {
  const version = r.version as number;
  const record = ProposalRecordSchema.parse({
    version,
    decision: r.decision,
    outcome: r.outcome,
    citedRuleIds: parseJson(z.array(PolicyRuleIdSchema), r.cited_rule_ids),
    knownIssueId: r.known_issue_id,
    routing: r.routing,
    routingReasons: parseJson(z.array(RoutingReasonSchema), r.routing_reasons),
    conflict: r.conflict,
    customerInfoNeeded: parseJsonOrNull(z.array(z.string()), r.customer_info_needed),
    source: r.source,
    messageId: r.message_id,
    isRevision: version > 1,
  });
  return { ...record, id: r.id as number, caseId: r.case_id as number, policyOutcomeId: r.policy_outcome_id as number, createdAt: r.created_at as string };
}

export function getLatestProposal(db: Db, caseId: number): StoredProposal | null {
  const r = db.prepare('SELECT * FROM app_proposals WHERE case_id = ? ORDER BY version DESC LIMIT 1').get(caseId) as Row | undefined;
  return r ? toRecord(r) : null;
}

export function listProposals(db: Db, caseId: number): StoredProposal[] {
  return (db.prepare('SELECT * FROM app_proposals WHERE case_id = ? ORDER BY version').all(caseId) as Row[]).map(toRecord);
}
