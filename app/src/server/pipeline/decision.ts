// POST /decision (PRD AC-41, AC-42, AC-43): confirm the current proposal or override it, closing the case.
import { FinalDecisionInputSchema, type FinalDecisionInput } from '@/domain/types';
import { t } from '@/lib/messages-pl';
import { closeCase, DbError, getFinalDecision, getLatestPolicyOutcome, getLatestProposal, withTransaction, type StoredFinalDecision } from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { ApiError } from '@/server/http/errors';
import { loadCase } from './steps';

function parseDecisionInput(body: unknown): FinalDecisionInput {
  const parsed = FinalDecisionInputSchema.safeParse(body);
  if (parsed.success) return parsed.data;
  if (parsed.error.issues.some((i) => i.message === 'OVERRIDE_REASON_TOO_SHORT')) {
    throw new ApiError(400, 'OVERRIDE_REASON_TOO_SHORT', t.OVERRIDE_REASON_TOO_SHORT, { reason: t.OVERRIDE_REASON_TOO_SHORT });
  }
  throw new ApiError(400, 'VALIDATION_FAILED', 'Nieprawidłowe dane decyzji');
}

/** `readBody` returns the parsed JSON (or throws ApiError 400); the closed check comes first so a closed case always answers 409. */
export function submitDecision(db: Db, caseId: number, readBody: () => unknown): StoredFinalDecision {
  const record = loadCase(db, caseId);
  if (record.status !== 'open') throw new ApiError(409, 'CASE_CLOSED', 'Zgłoszenie jest zamknięte');
  const input = parseDecisionInput(readBody());
  try {
    return withTransaction(db, () => {
      const proposal = getLatestProposal(db, caseId);
      if (input.action === 'confirm') {
        if (!proposal || proposal.decision === null) {
          throw new ApiError(409, 'NO_PROPOSAL', 'Brak propozycji decyzji do zatwierdzenia');
        }
        if (proposal.policyOutcomeId !== getLatestPolicyOutcome(db, caseId)?.id) {
          throw new ApiError(
            409,
            'PROPOSAL_OUTDATED',
            'Propozycja jest nieaktualna — poproś asystenta o nową propozycję lub zmień decyzję ręcznie',
          );
        }
        closeCase(db, caseId, { decision: proposal.decision, source: 'ai', proposalId: proposal.id, overrideReason: null });
      } else {
        if (proposal && proposal.decision === input.decision) {
          throw new ApiError(400, 'SAME_AS_PROPOSAL', 'Wybierz decyzję inną niż propozycja');
        }
        closeCase(db, caseId, { decision: input.decision, source: 'human', proposalId: proposal?.id ?? null, overrideReason: input.reason });
      }
      return getFinalDecision(db, caseId)!;
    });
  } catch (e) {
    if (e instanceof DbError && e.code === 'CASE_CLOSED') throw new ApiError(409, 'CASE_CLOSED', 'Zgłoszenie jest zamknięte');
    throw e;
  }
}
