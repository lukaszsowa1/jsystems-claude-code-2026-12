// Agent turn as a UI message stream (ADR-001 section 3.8, D-15, D-16).
// Persistence happens in `onEnd` (awaited before the response body closes), never for a failed turn.
import { randomUUID } from 'node:crypto';
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type InferUIMessageChunk,
} from 'ai';
import type { ChatUIMessage } from '@/lib/chat-types';
import { t } from '@/lib/messages-pl';
import { getConfig } from '@/server/config';
import { appendMessages, listMessages, setStep, withTransaction, type NewMessage } from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { agentModel, costOf, StepError, stepSignal, toStepError } from '@/server/openrouter';
import { ApiError } from '@/server/http/errors';
import { abandonClaim, assertClaimCurrent, assertStillOpen, stepAttempts, stepFailureMessage } from '@/server/pipeline/steps';
import { recordModelCall } from '@/server/telemetry/model-ledger';
import { buildCaseContextBlock, loadContextData } from './context';
import { modelUserMessage, toChatMessages, toModelMessages, userChatMessage } from './history';
import { buildSystemPrompt } from './prompt';
import { createAgentTools, persistProposals, prepareProposal, type PreparedProposal, type StoredProposalView } from './tools';

export interface AgentTurn {
  db: Db;
  caseId: number;
  kind: 'initial' | 'chat';
  /** Text of the new user message (chat turns only). */
  userText?: string;
  /** Client disconnect signal; combined with the step timeout. */
  signal?: AbortSignal;
}

type Chunk = InferUIMessageChunk<ChatUIMessage>;

// One streaming chat turn per case (in-process). The entry is removed when the turn ends; a timer frees it
// if the response is never consumed (no onEnd).
const activeTurns = new Map<number, Promise<void>>();

function acquireTurn(caseId: number, safetyMs: number): () => void {
  if (activeTurns.has(caseId)) {
    throw new ApiError(409, 'CHAT_BUSY', 'Asystent odpowiada na poprzednią wiadomość — poczekaj na zakończenie');
  }
  let done!: () => void;
  const promise = new Promise<void>((resolve) => (done = resolve));
  activeTurns.set(caseId, promise);
  const timer = setTimeout(release, 2 * safetyMs + 30_000);
  timer.unref();
  function release(): void {
    clearTimeout(timer);
    if (activeTurns.get(caseId) === promise) activeTurns.delete(caseId);
    done();
  }
  return release;
}

const proposalChunk = (p: StoredProposalView): Chunk => ({ type: 'data-proposal', id: `proposal-${p.version}`, data: p });

export function agentStreamResponse(turn: AgentTurn): Response {
  const { db, caseId, kind } = turn;
  const config = getConfig();
  const releaseTurn = kind === 'chat' ? acquireTurn(caseId, config.stepTimeoutMs) : () => {};
  // The initial turn owns the `running` claim set by the caller; a result is stored only while it is current.
  const claimedAttempts = kind === 'initial' ? stepAttempts(db, caseId, 'agent') : 0;
  const assistantId = randomUUID();
  const userMessage = kind === 'chat' ? userChatMessage(randomUUID(), turn.userText ?? '') : null;
  const stored = toChatMessages(listMessages(db, caseId));
  const originalMessages = userMessage ? [...stored, userMessage] : stored;
  // The model sees the new user text with angle brackets escaped; the stored copy stays raw.
  const modelHistory = userMessage ? [...stored, modelUserMessage(userMessage.id, turn.userText ?? '')] : stored;
  const signal = AbortSignal.any([stepSignal(), ...(turn.signal ? [turn.signal] : [])]);

  let failure: StepError | null = null;
  let completed = false;
  const prepared: PreparedProposal[] = [];
  let streamError: unknown;
  const failureText = (e: StepError) => (kind === 'initial' ? stepFailureMessage('agent', e.code) : t.CHAT_FAILED);

  const stream = createUIMessageStream<ChatUIMessage>({
    originalMessages,
    generateId: () => assistantId,
    onError: (e) => failureText(toStepError(e)),
    execute: async ({ writer }) => {
      writer.write({ type: 'start' });
      try {
        const data = loadContextData(db, caseId);
        const instructions = buildSystemPrompt({
          type: data.caseInfo.type,
          productId: data.facts.productId,
          contextBlock: buildCaseContextBlock(data),
        });
        const messages = await toModelMessages(modelHistory);
        const tools = createAgentTools({
          db,
          caseId,
          customerId: data.facts.customerId,
          messageId: assistantId,
          prepared,
          onProposal: (p) => writer.write(proposalChunk(p)),
        });
        let mark = Date.now();
        const result = streamText({
          model: agentModel(),
          instructions,
          messages,
          tools,
          stopWhen: isStepCount(config.chatMaxSteps),
          abortSignal: signal,
          providerOptions: { openrouter: { reasoning: { effort: config.agentReasoningEffort, exclude: true } } },
          onError: ({ error }) => {
            streamError = error;
          },
          onStepEnd: (step) => {
            const now = Date.now();
            if (step.response.id) {
              recordModelCall({
                kind: 'agent',
                requestId: step.response.id,
                model: step.response.modelId,
                costUsd: costOf(step.providerMetadata) ?? undefined,
                durationMs: now - mark,
              });
            }
            mark = now;
          },
        });

        const tail = new TransformStream<Chunk, Chunk>({
          transform(chunk, controller) {
            if (chunk.type === 'error') failure ??= toStepError(streamError ?? new Error(chunk.errorText));
            if (chunk.type === 'abort') {
              failure ??= toStepError(signal.reason ?? new Error('Przerwano'));
              controller.enqueue({ type: 'error', errorText: failureText(failure) });
              return;
            }
            controller.enqueue(chunk);
          },
          flush(controller) {
            if (failure) {
              writer.setOutcome({ status: 'failed', error: failure });
              return;
            }
            try {
              if (kind === 'initial') {
                // No record_proposal call: store the policy fallback (routing human, D-15).
                if (prepared.length === 0) {
                  const fallback = prepareProposal(db, caseId, assistantId, null, 0);
                  prepared.push(fallback);
                  controller.enqueue(proposalChunk(fallback.proposal));
                }
                // The mandatory notice is the final text part (D-16).
                controller.enqueue({ type: 'text-start', id: 'notice' });
                controller.enqueue({ type: 'text-delta', id: 'notice', delta: t.MANDATORY_NOTICE });
                controller.enqueue({ type: 'text-end', id: 'notice' });
              }
              if (kind === 'initial' || prepared.length > 0) controller.enqueue({ type: 'data-panel', data: { refresh: true }, transient: true });
              controller.enqueue({ type: 'finish' });
              completed = true;
              writer.setOutcome({ status: 'completed' });
            } catch (e) {
              failure = toStepError(e);
              controller.enqueue({ type: 'error', errorText: failureText(failure) });
              writer.setOutcome({ status: 'failed', error: failure });
            }
          },
        });

        writer.merge(
          toUIMessageStream({
            stream: result.stream,
            tools,
            sendStart: false,
            sendFinish: false,
            sendReasoning: false,
            onError: (e) => failureText(toStepError(e)),
          }).pipeThrough(tail),
        );
      } catch (e) {
        failure = toStepError(e);
        writer.write({ type: 'error', errorText: failureText(failure) });
        writer.setOutcome({ status: 'failed', error: failure });
      }
    },
    onEnd: ({ responseMessage }) => {
      try {
        if (!completed || failure) {
          if (kind === 'initial') {
            abandonClaim(db, caseId, 'agent', claimedAttempts, failure ?? new StepError('UPSTREAM_ERROR', 'Połączenie zostało przerwane'));
          }
          return;
        }
        try {
          withTransaction(db, () => {
            // Same transaction as the writes: a case closed while streaming gets nothing stored.
            assertStillOpen(db, caseId);
            if (kind === 'initial') assertClaimCurrent(db, caseId, 'agent', claimedAttempts);
            const rows: NewMessage[] = [{ id: assistantId, role: 'assistant', parts: responseMessage.parts }];
            if (userMessage) rows.unshift({ id: userMessage.id, role: 'user', parts: userMessage.parts });
            appendMessages(db, caseId, rows);
            persistProposals(db, caseId, prepared);
            if (kind === 'initial') setStep(db, caseId, 'agent', { status: 'done' });
          });
        } catch (e) {
          if (!(e instanceof ApiError)) console.error('[agent] could not store the turn', e instanceof Error ? e.message : 'unknown');
          // Closed case or superseded claim: terminal state only while the claim is still current.
          if (kind === 'initial') abandonClaim(db, caseId, 'agent', claimedAttempts, e instanceof ApiError ? null : toStepError(e));
        }
      } finally {
        releaseTurn();
      }
    },
  });

  return createUIMessageStreamResponse({ stream });
}
