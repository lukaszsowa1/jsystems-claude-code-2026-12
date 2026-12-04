// @vitest-environment jsdom
// T22: chat message rendering (PRD 4.5-4.8, AC-37, AC-38, ADR-003 3.4, D-33, TAC-003-06). Pure render tests.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MessageItem } from '@/components/case-chat/MessageItem';
import type { ChatUIMessage } from '@/lib/chat-types';
import agentDone from '../../../fixtures/api/case-agent-done.json';
import type { CaseViewData } from '@/components/case-view/types';
import { toChatMessages } from '@/components/case-chat/CaseChat';

afterEach(cleanup);

const assistant = (parts: ChatUIMessage['parts']): ChatUIMessage => ({ id: 'a1', role: 'assistant', parts });
const proposal = (isRevision: boolean) =>
  ({
    type: 'data-proposal',
    id: 'proposal-2',
    data: {
      version: isRevision ? 2 : 1,
      decision: 'partial_refund',
      outcome: 'refund',
      citedRuleIds: ['C3'],
      knownIssueId: null,
      routing: 'ready',
      routingReasons: [],
      conflict: null,
      customerInfoNeeded: null,
      source: 'agent',
      messageId: 'a1',
      isRevision,
    },
  }) as ChatUIMessage['parts'][number];

describe('MessageItem', () => {
  it('renders Markdown headings and lists from assistant text', () => {
    render(<MessageItem message={assistant([{ type: 'text', text: '### Dzień dobry\n\n- jeden\n- dwa' }])} />);
    expect(screen.getByRole('heading', { name: 'Dzień dobry' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('renders HTML in assistant Markdown as text, never as elements (TAC-003-06)', () => {
    const { container } = render(<MessageItem message={assistant([{ type: 'text', text: 'Klient napisał: <img src=x onerror=alert(1)> oraz <script>alert(2)</script>' }])} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('opens links in a new tab with noopener noreferrer', () => {
    render(<MessageItem message={assistant([{ type: 'text', text: '[karta](https://example.com/karta)' }])} />);
    const link = screen.getByRole('link', { name: 'karta' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('shows each tool use as one muted Polish line', () => {
    render(
      <MessageItem
        message={assistant([
          { type: 'tool-lookup_order', toolCallId: '1', state: 'output-available', input: { orderId: 4884 }, output: {} },
          { type: 'tool-lookup_customer_history', toolCallId: '2', state: 'output-available', input: {}, output: {} },
          { type: 'tool-search_product_cards', toolCallId: '3', state: 'output-available', input: { query: 'bateria' }, output: [] },
          { type: 'tool-record_proposal', toolCallId: '4', state: 'output-available', input: {}, output: {} },
        ] as ChatUIMessage['parts'])}
      />,
    );
    expect(screen.getByText('Sprawdzono zamówienie')).toBeInTheDocument();
    expect(screen.getByText('Sprawdzono historię klienta')).toBeInTheDocument();
    expect(screen.getByText('Przeszukano karty produktów: „bateria”')).toBeInTheDocument();
    expect(screen.getByText('Zapisano propozycję')).toBeInTheDocument();
  });

  it('renders a compact proposal card and labels a revision "Zmieniona propozycja"', () => {
    const { rerender } = render(<MessageItem message={assistant([proposal(false)])} />);
    expect(screen.getByText('Częściowy zwrot')).toBeInTheDocument();
    expect(screen.queryByText('Zmieniona propozycja')).toBeNull();
    rerender(<MessageItem message={assistant([proposal(true)])} />);
    expect(screen.getByText('Zmieniona propozycja')).toBeInTheDocument();
  });

  it('styles user and assistant bubbles differently', () => {
    const { container, rerender } = render(<MessageItem message={{ id: 'u', role: 'user', parts: [{ type: 'text', text: 'Pytanie' }] }} />);
    expect(container.firstElementChild).toHaveAttribute('data-role', 'user');
    expect(screen.getByText('Pytanie')).toBeInTheDocument();
    rerender(<MessageItem message={assistant([{ type: 'text', text: 'Odpowiedź' }])} />);
    expect(container.firstElementChild).toHaveAttribute('data-role', 'assistant');
  });

  it('renders a system event as a centred note, not a bubble', () => {
    render(<MessageItem message={{ id: 's', role: 'system', parts: [{ type: 'text', text: 'Zmieniono dane sprawy: data zakupu' }] }} />);
    expect(screen.getByRole('note')).toHaveTextContent('Zmieniono dane sprawy: data zakupu');
  });
});

describe('toChatMessages', () => {
  it('maps stored records to UI messages and system_event to the system role, keeping the stored order', () => {
    const stored = (agentDone.body as unknown as CaseViewData).messages;
    const withEvent = [...stored, { id: 'ev1', seq: 99, role: 'system_event' as const, parts: [{ type: 'text', text: 'Nowa ocena Jev' }], createdAt: '2026-12-04T11:00:00.000Z' }];
    const ui = toChatMessages(withEvent);
    expect(ui).toHaveLength(stored.length + 1);
    expect(ui[0]).toMatchObject({ id: stored[0].id, role: 'assistant' });
    expect(ui.at(-1)).toMatchObject({ id: 'ev1', role: 'system' });
  });
});
