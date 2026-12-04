'use client';

// First message of a case (ADR-005 D-57): AI SDK UI has no way to start an assistant turn without a user message, so the
// trigger is POSTed with fetch and the SSE body is read with readUIMessageStream; every partial assistant message is mirrored
// into the useChat instance with setMessages. No user bubble is ever created.
import { parseJsonEventStream, readUIMessageStream, uiMessageChunkSchema, type UIMessageChunk } from 'ai';
import { useCallback, useRef, useState } from 'react';
import type { ChatUIMessage } from '@/lib/chat-types';
import { readApiError, type StepFailure } from '@/components/case-view/types';

export type InitialProposalStatus = 'idle' | 'streaming' | 'ready' | 'error';

type SetMessages = (update: ChatUIMessage[] | ((prev: ChatUIMessage[]) => ChatUIMessage[])) => void;

export interface UseInitialProposalOptions {
  caseId: number;
  setMessages: SetMessages;
  /** Called once per attempt, after the stream ended or failed (the caller refetches the case). */
  onFinished: () => void;
}

export function useInitialProposal({ caseId, setMessages, onFinished }: UseInitialProposalOptions) {
  const [status, setStatus] = useState<InitialProposalStatus>('idle');
  const [error, setError] = useState<StepFailure | null>(null);
  const active = useRef(false);

  const start = useCallback(async () => {
    if (active.current) return;
    active.current = true;
    setError(null);
    setStatus('streaming');
    let draftId: string | null = null;
    const fail = (failure: StepFailure) => {
      const id = draftId;
      if (id) setMessages((prev) => prev.filter((m) => m.id !== id));
      setError(failure);
      setStatus('error');
    };
    try {
      const res = await fetch(`/api/cases/${caseId}/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ trigger: 'initial-proposal' }),
      });
      if (!res.ok || !res.body) {
        fail(res.ok ? { code: 'EMPTY_RESPONSE', message: '' } : await readApiError(res));
        return;
      }

      let streamError: string | null = null;
      const chunks = parseJsonEventStream({ stream: res.body, schema: uiMessageChunkSchema }).pipeThrough(
        new TransformStream<{ success: boolean; value?: UIMessageChunk; error?: unknown }, UIMessageChunk>({
          transform(result, controller) {
            if (!result.success || !result.value) {
              controller.error(result.error ?? new Error('Nieprawidłowy strumień'));
              return;
            }
            if (result.value.type === 'error') streamError = result.value.errorText;
            controller.enqueue(result.value);
          },
        }),
      );

      for await (const message of readUIMessageStream<ChatUIMessage>({ stream: chunks })) {
        draftId = message.id;
        const snapshot = message;
        setMessages((prev) => {
          const index = prev.findIndex((m) => m.id === snapshot.id);
          return index === -1 ? [...prev, snapshot] : prev.map((m, i) => (i === index ? snapshot : m));
        });
      }
      if (streamError !== null) fail({ code: 'STREAM_ERROR', message: streamError });
      else setStatus('ready');
    } catch {
      fail({ code: 'NETWORK_ERROR', message: '' });
    } finally {
      active.current = false;
      onFinished();
    }
  }, [caseId, setMessages, onFinished]);

  return { status, error, start };
}
