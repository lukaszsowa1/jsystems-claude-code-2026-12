// Reads a UI message stream response (SSE) the way useChat does: SSE lines -> UIMessageChunk -> readUIMessageStream.
import { readUIMessageStream, type UIMessageChunk } from 'ai';
import type { ChatUIMessage } from '@/lib/chat-types';

export interface ReadStreamResult {
  chunks: UIMessageChunk[];
  message: ChatUIMessage | null;
  /** ms from the call to the first non-control chunk, and to the end of the body. */
  firstTokenMs: number | null;
  totalMs: number;
  errors: string[];
}

function parseSse(body: ReadableStream<Uint8Array>): ReadableStream<UIMessageChunk> {
  const decoder = new TextDecoder();
  let buffer = '';
  return body.pipeThrough(
    new TransformStream<Uint8Array, UIMessageChunk>({
      transform(bytes, controller) {
        buffer += decoder.decode(bytes, { stream: true });
        let index: number;
        while ((index = buffer.indexOf('\n\n')) !== -1) {
          const event = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          for (const line of event.split('\n')) {
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (payload !== '' && payload !== '[DONE]') controller.enqueue(JSON.parse(payload) as UIMessageChunk);
          }
        }
      },
    }),
  );
}

export async function readChatResponse(response: Response, startedAt: number = Date.now()): Promise<ReadStreamResult> {
  if (!response.body) throw new Error('Odpowiedź bez treści');
  const chunks: UIMessageChunk[] = [];
  let firstTokenMs: number | null = null;
  const tap = parseSse(response.body).pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(chunk, controller) {
        chunks.push(chunk);
        if (firstTokenMs === null && chunk.type === 'text-delta') firstTokenMs = Date.now() - startedAt;
        controller.enqueue(chunk);
      },
    }),
  );
  let message: ChatUIMessage | null = null;
  for await (const m of readUIMessageStream<ChatUIMessage>({ stream: tap })) message = m;
  const errors = chunks.flatMap((c) => (c.type === 'error' ? [c.errorText] : []));
  return { chunks, message, firstTokenMs, totalMs: Date.now() - startedAt, errors };
}

export function textParts(message: ChatUIMessage | null): string[] {
  return (message?.parts ?? []).flatMap((p) => (p.type === 'text' ? [p.text] : []));
}
