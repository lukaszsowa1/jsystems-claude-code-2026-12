// POST /api/cases/{id}/chat orchestration: preconditions, then the agent stream (ADR-001 section 3.1 and 3.8).
import { t } from '@/lib/messages-pl';
import { setStep, withTransaction } from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { ApiError } from '@/server/http/errors';
import { assertCanRun } from '@/server/pipeline/state-machine';
import { loadCase, stepStates } from '@/server/pipeline/steps';
import { parseChatBody } from './history';
import { agentStreamResponse } from './stream';

export { createAgentTools, persistProposals, prepareProposal } from './tools';
export { agentStreamResponse } from './stream';
export { parseChatBody } from './history';

/**
 * Validates the request against the case and step state, then returns the streaming response.
 * Errors before the stream starts are ApiErrors (404, 400, 409); later failures are error parts in the stream.
 */
export function handleChat(db: Db, caseId: number, body: unknown, signal?: AbortSignal): Response {
  const record = loadCase(db, caseId);
  if (record.status !== 'open') throw new ApiError(409, 'CASE_CLOSED', 'Zgłoszenie jest zamknięte');
  const request = parseChatBody(body);

  if (request.kind === 'initial') {
    // Atomic check + running, so a double submit cannot start two first messages.
    withTransaction(db, () => {
      assertCanRun('agent', stepStates(db, caseId), record.status);
      setStep(db, caseId, 'agent', { status: 'running' });
    });
    return agentStreamResponse({ db, caseId, kind: 'initial', signal });
  }

  const agent = stepStates(db, caseId).agent;
  if (agent === 'skipped') throw new ApiError(409, 'AGENT_UNAVAILABLE', t.AGENT_UNAVAILABLE);
  if (agent === 'running') throw new ApiError(409, 'STEP_RUNNING', 'Pierwsza wiadomość jest jeszcze generowana');
  if (agent !== 'done') throw new ApiError(409, 'STEP_ORDER', 'Czat jest dostępny po przygotowaniu propozycji decyzji');
  return agentStreamResponse({ db, caseId, kind: 'chat', userText: request.text, signal });
}
