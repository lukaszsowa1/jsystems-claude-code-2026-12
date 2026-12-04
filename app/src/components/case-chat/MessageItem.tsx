'use client';

// One chat message (ADR-003 3.4, D-33): assistant text is Markdown without raw HTML, so echoed customer text such as
// "<img onerror=...>" is shown as text. No dangerouslySetInnerHTML, no rehype-raw.
import type { HTMLAttributes, ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import type { ChatUIMessage } from '@/lib/chat-types';
import { isKnownToolPart, ToolLine } from './ToolLine';
import { ProposalCard, type ProposalCardData } from './ProposalCard';
import { SystemNote } from './SystemNote';

/** Styled replacements for Markdown elements; the `node` prop of react-markdown is dropped so it never reaches the DOM. */
function styled(Tag: 'a' | 'h3' | 'h4' | 'p' | 'ul' | 'ol' | 'li' | 'code', className: string, extra: HTMLAttributes<HTMLElement> & { target?: string; rel?: string } = {}) {
  function Element(props: HTMLAttributes<HTMLElement> & { node?: unknown }) {
    const { node, ...rest } = props;
    void node;
    const Component = Tag as 'p';
    return <Component {...rest} {...extra} className={className} />;
  }
  return Element;
}

const H2 = 'mt-3 mb-1 text-lg font-bold text-text-strong first:mt-0';
const MARKDOWN: Components = {
  a: styled('a', 'font-semibold text-brand-primary underline', { target: '_blank', rel: 'noopener noreferrer' }),
  h1: styled('h3', H2),
  h2: styled('h3', H2),
  h3: styled('h3', 'mt-3 mb-1 text-md font-bold text-text-strong first:mt-0'),
  h4: styled('h4', 'mt-2 mb-1 text-md font-semibold text-text-strong'),
  p: styled('p', 'my-2 first:mt-0 last:mb-0'),
  ul: styled('ul', 'my-2 list-disc pl-5'),
  ol: styled('ol', 'my-2 list-decimal pl-5'),
  li: styled('li', 'my-0.5'),
  code: styled('code', 'rounded-xs bg-background-muted/60 px-1 text-sm'),
};

function textOf(message: ChatUIMessage): string {
  return message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('');
}

export function MessageItem({ message }: { message: ChatUIMessage }) {
  if (message.role === 'system') return <SystemNote text={textOf(message)} />;

  const user = message.role === 'user';
  const content: ReactNode[] = message.parts.map((part, i) => {
    if (part.type === 'text') {
      return user ? (
        <p key={i} className="whitespace-pre-wrap">
          {part.text}
        </p>
      ) : (
        <Markdown key={i} components={MARKDOWN}>
          {part.text}
        </Markdown>
      );
    }
    if (isKnownToolPart(part.type)) return <ToolLine key={i} part={part as { type: string; state?: string; input?: unknown }} />;
    if (part.type === 'data-proposal') return <ProposalCard key={i} proposal={(part as { data: ProposalCardData }).data} />;
    return null;
  });

  return (
    <div data-role={message.role} className={`my-3 flex ${user ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-lg px-4 py-3 text-md leading-relaxed ${
          user ? 'bg-brand-primary text-white' : 'bg-background-light text-text-primary'
        }`}
      >
        {content}
      </div>
    </div>
  );
}
