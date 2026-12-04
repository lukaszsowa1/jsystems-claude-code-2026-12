// @vitest-environment jsdom
// T22: first message outside useChat's send path (ADR-005 D-57). `fetch` is stubbed only for our own chat endpoint, with the
// SSE stream and the JSON error captured from the real dev server (tests/fixtures/api/chat-*.{sse,json}); no model call is replaced.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useInitialProposal } from '@/components/case-chat/useInitialProposal';
import type { ChatUIMessage } from '@/lib/chat-types';
import closedError from '../../../fixtures/api/chat-closed-error.json';

const SSE = readFileSync(join(process.cwd(), 'tests/fixtures/api/chat-initial-proposal.sse'), 'utf8');

function sseResponse(text: string, chunkSize = 97): Response {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(offset, offset + chunkSize));
      offset += chunkSize;
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup() {
  let messages: ChatUIMessage[] = [];
  const history: ChatUIMessage[][] = [];
  const setMessages = vi.fn((update: ChatUIMessage[] | ((prev: ChatUIMessage[]) => ChatUIMessage[])) => {
    messages = typeof update === 'function' ? update(messages) : update;
    history.push(messages);
  });
  const onFinished = vi.fn();
  const hook = renderHook(() => useInitialProposal({ caseId: 3, setMessages, onFinished }));
  return { ...hook, setMessages, onFinished, history, messages: () => messages };
}

describe('useInitialProposal', () => {
  it('posts the trigger, mirrors the streamed assistant message into the chat and finishes ready', async () => {
    fetchMock.mockResolvedValue(sseResponse(SSE));
    const { result, onFinished, messages, history } = setup();
    await act(async () => {
      await result.current.start();
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/cases/3/chat');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ trigger: 'initial-proposal' });

    expect(result.current.status).toBe('ready');
    expect(onFinished).toHaveBeenCalledTimes(1);
    // One assistant message, no user bubble, updated in place while streaming.
    expect(messages()).toHaveLength(1);
    expect(messages()[0].role).toBe('assistant');
    expect(history.length).toBeGreaterThan(3);
    const final = messages()[0];
    const texts = final.parts.filter((p) => p.type === 'text').map((p) => (p as { text: string }).text);
    expect(texts.at(-1)).toBe('To jest propozycja decyzji przygotowana przez AI. Ostateczną decyzję podejmuje pracownik.');
    expect(final.parts.some((p) => p.type === 'data-proposal')).toBe(true);
  });

  it('reports status streaming while the stream is open', async () => {
    fetchMock.mockResolvedValue(sseResponse(SSE, 40));
    const { result } = setup();
    let done!: Promise<void>;
    act(() => {
      done = result.current.start();
    });
    await waitFor(() => expect(result.current.status).toBe('streaming'));
    await act(async () => {
      await done;
    });
    expect(result.current.status).toBe('ready');
  });

  it('turns a JSON error before streaming into an error with the server message', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(closedError.body), { status: closedError.capture.httpStatus }));
    const { result, onFinished, messages } = setup();
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toEqual({ code: 'CASE_CLOSED', message: 'Zgłoszenie jest zamknięte' });
    expect(messages()).toHaveLength(0);
    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it('turns an error chunk in the stream into an error and removes the partial message', async () => {
    const beforeFinish = SSE.slice(0, SSE.indexOf('data: {"type":"finish"}'));
    const failing = `${beforeFinish}data: {"type":"error","errorText":"Krok Propozycja decyzji nie powiódł się: limit czasu"}\n\ndata: [DONE]\n\n`;
    fetchMock.mockResolvedValue(sseResponse(failing));
    const { result, messages } = setup();
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error?.message).toBe('Krok Propozycja decyzji nie powiódł się: limit czasu');
    expect(messages()).toHaveLength(0);
  });

  it('turns a network error into an error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const { result } = setup();
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error?.code).toBe('NETWORK_ERROR');
  });

  it('ignores a second start while the first is running', async () => {
    fetchMock.mockResolvedValue(sseResponse(SSE, 60));
    const { result } = setup();
    await act(async () => {
      await Promise.all([result.current.start(), result.current.start()]);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
