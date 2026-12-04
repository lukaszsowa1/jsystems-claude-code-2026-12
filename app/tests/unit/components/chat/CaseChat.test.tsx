// @vitest-environment jsdom
// T22: chat area and composer (PRD 4.5-4.8, AC-43, AC-45, AC-46, ADR-003 3.4). Presentational: the hook wiring is in CaseView.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CaseChat, type CaseChatProps } from '@/components/case-chat/CaseChat';
import type { ChatUIMessage } from '@/lib/chat-types';

afterEach(cleanup);

const MESSAGES: ChatUIMessage[] = [{ id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'Propozycja' }] }];

function setup(over: Partial<CaseChatProps> = {}) {
  const props: CaseChatProps = {
    messages: MESSAGES,
    status: 'ready',
    closed: false,
    agentUnavailable: false,
    onSend: vi.fn(),
    onStop: vi.fn(),
    onRetry: vi.fn(),
    ...over,
  };
  const view = render(<CaseChat {...props} />);
  return { props, ...view, input: () => screen.getByRole('textbox') as HTMLTextAreaElement };
}

describe('CaseChat composer', () => {
  it('sends on Enter and keeps a newline on Shift+Enter', () => {
    const { props, input } = setup();
    fireEvent.change(input(), { target: { value: 'Dlaczego?' } });
    fireEvent.keyDown(input(), { key: 'Enter', shiftKey: true });
    expect(props.onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(props.onSend).toHaveBeenCalledWith('Dlaczego?');
    expect(input().value).toBe('');
  });

  it('does not send an empty message', () => {
    const { props, input } = setup();
    fireEvent.change(input(), { target: { value: '   ' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('sends with the Wyślij button', () => {
    const { props, input } = setup();
    fireEvent.change(input(), { target: { value: 'Pytanie' } });
    fireEvent.click(screen.getByRole('button', { name: 'Wyślij' }));
    expect(props.onSend).toHaveBeenCalledWith('Pytanie');
  });

  it('is disabled while streaming and offers Zatrzymaj', () => {
    const { props, input } = setup({ status: 'streaming' });
    expect(input()).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Wyślij' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Zatrzymaj' }));
    expect(props.onStop).toHaveBeenCalled();
  });

  it('is disabled with "Sprawa zamknięta" on a closed case (AC-43)', () => {
    const { input } = setup({ closed: true });
    expect(input()).toBeDisabled();
    expect(input()).toHaveAttribute('placeholder', 'Sprawa zamknięta');
    expect(screen.getByRole('button', { name: 'Wyślij' })).toBeDisabled();
  });

  it('tells the user the assistant is unavailable and disables the composer (AC-45)', () => {
    const { input } = setup({ agentUnavailable: true });
    expect(screen.getByText('Asystent jest niedostępny — podejmij decyzję ręcznie')).toBeInTheDocument();
    expect(input()).toBeDisabled();
  });

  it('shows the error with Ponów and keeps the user text in the input (AC-46)', () => {
    const { props, input, rerender } = setup();
    fireEvent.change(input(), { target: { value: 'Moje pytanie' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(input().value).toBe('');
    rerender(<CaseChat {...props} status="error" />);
    expect(screen.getByText('Nie udało się uzyskać odpowiedzi. Spróbuj ponownie.')).toBeInTheDocument();
    expect(input().value).toBe('Moje pytanie');
    fireEvent.click(screen.getByRole('button', { name: 'Ponów' }));
    expect(props.onRetry).toHaveBeenCalledWith('Moje pytanie');
  });

  it('shows the server message instead of the generic one when the chat is busy (409 CHAT_BUSY)', () => {
    setup({ status: 'error', errorMessage: 'Poprzednia odpowiedź jest jeszcze generowana' });
    expect(screen.getByRole('alert')).toHaveTextContent('Poprzednia odpowiedź jest jeszcze generowana');
    expect(screen.getByRole('button', { name: 'Ponów' })).toBeInTheDocument();
  });

  it('renders the stored messages', () => {
    setup();
    expect(screen.getByText('Propozycja')).toBeInTheDocument();
  });
});
