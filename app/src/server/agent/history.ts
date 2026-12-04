// Chat request parsing and stored-history conversion (ADR-001 section 3.8, ADR-000 D-06).
// History always comes from the database; whatever the client sends besides the new message is ignored.
import { convertToModelMessages, type ModelMessage } from 'ai';
import { z } from 'zod';
import type { ChatUIMessage } from '@/lib/chat-types';
import type { StoredMessage } from '@/server/db';
import { ApiError } from '@/server/http/errors';
import { escapeAngles, escapeForTag } from '@/server/jev/state';

export const CHAT_MESSAGE_MAX_LENGTH = 4000;
/** Synthetic user turn that opens the conversation for the model (never stored, never shown). */
export const INITIAL_USER_PROMPT =
  'Zgłoszenie jest gotowe do oceny. Przygotuj pierwszą wiadomość z propozycją decyzji zgodnie z instrukcją.';

export type ChatRequest = { kind: 'initial' } | { kind: 'message'; text: string };

const TextPart = z.object({ type: z.literal('text'), text: z.string() });
const UserMessage = z.object({ role: z.literal('user'), parts: z.array(z.object({ type: z.string() }).loose()) });

function invalid(): ApiError {
  return new ApiError(400, 'VALIDATION_FAILED', 'Nieprawidłowe żądanie czatu');
}

/**
 * `{ trigger: 'initial-proposal' }` or `{ message }` (the new user message only). Extra fields, such as a
 * `messages` history or ids, are ignored; only the text parts of the message are used.
 */
export function parseChatBody(body: unknown): ChatRequest {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalid();
  const { trigger, message } = body as { trigger?: unknown; message?: unknown };
  const initial = trigger === 'initial-proposal';
  if (message === undefined || message === null) {
    if (initial) return { kind: 'initial' };
    throw invalid();
  }
  if (initial) throw invalid();
  const parsed = UserMessage.safeParse(message);
  if (!parsed.success) throw invalid();
  const text = parsed.data.parts
    .flatMap((p) => {
      const part = TextPart.safeParse(p);
      return part.success ? [part.data.text] : [];
    })
    .join('\n')
    .trim();
  if (text === '' || text.length > CHAT_MESSAGE_MAX_LENGTH) throw invalid();
  return { kind: 'message', text };
}

const textOfParts = (parts: unknown[]): string =>
  parts.flatMap((p) => ((p as { type?: unknown }).type === 'text' ? [String((p as { text: unknown }).text)] : [])).join('\n');

/**
 * Stored messages as UI messages for the model. System events become user-role notes wrapped in
 * `<system_event>` with escaped content; user text has `<` and `>` escaped, so the user cannot type the marker.
 */
export function toChatMessages(stored: StoredMessage[]): ChatUIMessage[] {
  return stored.map((m) => {
    if (m.role === 'system_event') {
      return { id: m.id, role: 'user' as const, parts: [{ type: 'text' as const, text: `<system_event>${escapeForTag(textOfParts(m.parts))}</system_event>` }] };
    }
    if (m.role === 'user') {
      const parts = m.parts.map((p) => {
        const part = p as { type?: unknown; text?: unknown };
        return part.type === 'text' && typeof part.text === 'string' ? { ...part, text: escapeAngles(part.text) } : p;
      });
      return { id: m.id, role: 'user' as const, parts } as ChatUIMessage;
    }
    return { id: m.id, role: m.role, parts: m.parts } as ChatUIMessage;
  });
}

export function userChatMessage(id: string, text: string): ChatUIMessage {
  return { id, role: 'user', parts: [{ type: 'text', text }] };
}

/** The new user message as the model sees it (angle brackets escaped); the stored copy stays raw. */
export function modelUserMessage(id: string, text: string): ChatUIMessage {
  return userChatMessage(id, escapeAngles(text));
}

/** Model messages: a leading assistant message gets the synthetic opening user turn; data parts are skipped. */
export async function toModelMessages(history: ChatUIMessage[]): Promise<ModelMessage[]> {
  const opening: ChatUIMessage[] =
    history.length === 0 || history[0].role === 'assistant' ? [userChatMessage('initial-prompt', INITIAL_USER_PROMPT)] : [];
  return convertToModelMessages([...opening, ...history], { ignoreIncompleteToolCalls: true });
}
