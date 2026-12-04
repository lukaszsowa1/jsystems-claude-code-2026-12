'use client';

import { useEffect, useRef } from 'react';
import type { ChatUIMessage } from '@/lib/chat-types';
import { MessageItem } from './MessageItem';

/** Maroon pulsing dots while an answer is on its way. */
function StreamingDots() {
  return (
    <div role="status" aria-label="Asystent odpowiada" className="my-3 flex gap-1 px-2">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-2 animate-pulse rounded-full bg-brand-primary" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </div>
  );
}

export function MessageList({ messages, waiting }: { messages: ChatUIMessage[]; waiting: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, waiting]);

  return (
    <div ref={ref} className="min-h-0 flex-1 overflow-y-auto px-4 py-2" aria-label="Rozmowa">
      {messages.map((m) => (
        <MessageItem key={m.id} message={m} />
      ))}
      {waiting ? <StreamingDots /> : null}
    </div>
  );
}
