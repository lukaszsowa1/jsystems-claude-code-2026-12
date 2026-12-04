'use client';

// Chat area (ADR-003 3.4): message list, error line and composer. `CaseChat` is presentational; `useCaseChat` binds
// AI SDK useChat to the case endpoint, sending only the new user message (ADR-000 D-06, D-30).
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useCallback, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { ChatUIMessage } from '@/lib/chat-types';
import { t } from '@/lib/messages-pl';
import type { StoredMessageView } from '@/components/case-view/types';
import { Composer } from './Composer';
import { MessageList } from './MessageList';

export type ChatStatus = 'submitted' | 'streaming' | 'ready' | 'error';

/** Stored records become UI messages; `system_event` rows get the `system` role and render as centred notes. */
export function toChatMessages(stored: StoredMessageView[]): ChatUIMessage[] {
  return stored.map((m) => ({ id: m.id, role: m.role === 'system_event' ? 'system' : m.role, parts: m.parts }) as ChatUIMessage);
}

export interface CaseChatProps {
  messages: ChatUIMessage[];
  status: ChatStatus;
  closed: boolean;
  agentUnavailable: boolean;
  /** The first message is streaming (outside useChat); the composer waits for it. */
  initialStreaming?: boolean;
  /** Server message of a refused turn (for example 409 CHAT_BUSY); the generic text is used without it. */
  errorMessage?: string;
  onSend: (text: string) => void;
  onStop: () => void;
  onRetry: (text: string) => void;
}

export function CaseChat({ messages, status, closed, agentUnavailable, initialStreaming = false, errorMessage, onSend, onStop, onRetry }: CaseChatProps) {
  const [draft, setDraft] = useState('');
  const [lastSent, setLastSent] = useState('');
  const [seenStatus, setSeenStatus] = useState<ChatStatus>(status);

  // A failed turn puts the text back into the input (AC-46). Adjusting state while rendering avoids an effect.
  if (status !== seenStatus) {
    setSeenStatus(status);
    if (status === 'error' && draft === '' && lastSent !== '') setDraft(lastSent);
  }

  const busy = status === 'submitted' || status === 'streaming' || initialStreaming;
  const locked = closed || agentUnavailable;

  const submit = () => {
    const text = draft.trim();
    if (text === '' || busy || locked) return;
    setLastSent(text);
    setDraft('');
    onSend(text);
  };

  const placeholder = closed ? 'Sprawa zamknięta' : agentUnavailable ? t.AGENT_UNAVAILABLE : 'Napisz do asystenta…';

  return (
    <section aria-label="Czat z asystentem" className="flex h-full min-h-0 flex-col">
      <MessageList messages={messages} waiting={busy} />
      <div className="flex flex-col gap-2 px-4 pt-2 pb-4">
        {agentUnavailable && !closed ? <p className="text-sm font-semibold text-brand-warning">{t.AGENT_UNAVAILABLE}</p> : null}
        {status === 'error' && !locked ? (
          <div role="alert" className="flex items-center gap-3 text-sm text-brand-error">
            <span>{errorMessage ?? t.CHAT_FAILED}</span>
            <Button
              variant="outline"
              onClick={() => {
                setDraft('');
                onRetry(lastSent);
              }}
            >
              Ponów
            </Button>
          </div>
        ) : null}
        <Composer
          value={draft}
          onChange={setDraft}
          onSubmit={submit}
          onStop={onStop}
          disabled={locked || busy}
          streaming={status === 'streaming' || status === 'submitted'}
          placeholder={placeholder}
        />
      </div>
    </section>
  );
}

export interface UseCaseChatOptions {
  caseId: number;
  initialMessages: ChatUIMessage[];
  /** Called for a `data-panel` hint and after every finished turn: refetch GET /api/cases/{id}. */
  onRefresh: () => void;
}

/** useChat keyed by the case id with the stored history; the transport sends only the last (new) user message. */
export function useCaseChat({ caseId, initialMessages, onRefresh }: UseCaseChatOptions) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport<ChatUIMessage>({
        api: `/api/cases/${caseId}/chat`,
        prepareSendMessagesRequest: ({ messages }) => ({ body: { message: messages.at(-1) } }),
      }),
    [caseId],
  );
  const chat = useChat<ChatUIMessage>({
    id: String(caseId),
    messages: initialMessages,
    transport,
    onData: (part) => {
      if (part.type === 'data-panel') onRefresh();
    },
    onFinish: () => onRefresh(),
  });

  const { setMessages, sendMessage } = chat;
  /** Removes a failed turn (the unsaved user message and any partial answer) so a resend does not duplicate it. */
  const dropFailedTurn = useCallback(
    (storedIds: Set<string>) => {
      setMessages((prev) => {
        let from = -1;
        prev.forEach((m, i) => {
          if (m.role === 'user' && !storedIds.has(m.id)) from = i;
        });
        return from === -1 ? prev : prev.slice(0, from);
      });
    },
    [setMessages],
  );
  const send = useCallback((text: string) => sendMessage({ text }), [sendMessage]);

  return { ...chat, send, dropFailedTurn, errorMessage: serverMessage(chat.error) };
}

/** useChat keeps the response text of a refused request; ADR-000 errors are JSON with a Polish message. */
function serverMessage(error: Error | undefined): string | undefined {
  if (!error) return undefined;
  try {
    const body = JSON.parse(error.message) as { error?: { message?: unknown } };
    return typeof body.error?.message === 'string' ? body.error.message : undefined;
  } catch {
    return undefined;
  }
}
