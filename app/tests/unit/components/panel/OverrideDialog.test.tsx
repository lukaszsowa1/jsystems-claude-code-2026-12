// @vitest-environment jsdom
// T23: override dialog (PRD 4.9, AC-42, ADR-003 3.5) and the shared focus-trapped Dialog. `fetch` is stubbed only for our
// own /decision endpoint with the captured success body.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from '@/components/ui/Dialog';
import { OverrideDialog } from '@/components/decision-panel/OverrideDialog';
import decisionOk from '../../../fixtures/api/decision-confirm-ok.json';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(current: 'accept' | 'reject' | 'partial_refund' | null = 'accept') {
  const onClose = vi.fn();
  const onDecided = vi.fn();
  render(<OverrideDialog caseId={3} currentDecision={current} onClose={onClose} onDecided={onDecided} />);
  const reason = () => screen.getByRole('textbox') as HTMLTextAreaElement;
  const save = () => screen.getByRole('button', { name: 'Zapisz decyzję' });
  return { onClose, onDecided, reason, save };
}

describe('OverrideDialog', () => {
  it('keeps Zapisz decyzję disabled for a 9-character reason and enables it at 10, with a live counter', () => {
    const { reason, save } = setup();
    fireEvent.click(screen.getByLabelText('Odrzucenie'));
    fireEvent.change(reason(), { target: { value: '123456789' } });
    expect(screen.getByText('9/10')).toBeInTheDocument();
    expect(save()).toBeDisabled();
    fireEvent.change(reason(), { target: { value: '1234567890' } });
    expect(screen.getByText('10/10')).toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it('counts trimmed characters, like the server does', () => {
    const { reason, save } = setup();
    fireEvent.click(screen.getByLabelText('Odrzucenie'));
    fireEvent.change(reason(), { target: { value: '   123456789   ' } });
    expect(save()).toBeDisabled();
  });

  it('disables the radio of the current proposal and offers the other two decisions', () => {
    setup('accept');
    expect(screen.getByLabelText('Uznanie')).toBeDisabled();
    expect(screen.getByLabelText('Odrzucenie')).toBeEnabled();
    expect(screen.getByLabelText('Częściowy zwrot')).toBeEnabled();
  });

  it('needs a decision as well as a reason', () => {
    const { reason, save } = setup();
    fireEvent.change(reason(), { target: { value: 'wystarczająco długi powód' } });
    expect(save()).toBeDisabled();
  });

  it('posts the override and reports the decision', async () => {
    fetchMock.mockResolvedValue(json(decisionOk.body));
    const { reason, save, onDecided } = setup();
    fireEvent.click(screen.getByLabelText('Częściowy zwrot'));
    fireEvent.change(reason(), { target: { value: 'Klient zgodził się na zwrot części kwoty' } });
    fireEvent.click(save());
    await waitFor(() => expect(onDecided).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/cases/3/decision');
    expect(JSON.parse(init.body as string)).toEqual({
      action: 'override',
      decision: 'partial_refund',
      reason: 'Klient zgodził się na zwrot części kwoty',
    });
  });

  it('shows the server error and stays open', async () => {
    fetchMock.mockResolvedValue(json({ error: { code: 'CASE_CLOSED', message: 'Zgłoszenie jest zamknięte' } }, 409));
    const { reason, save, onDecided } = setup();
    fireEvent.click(screen.getByLabelText('Odrzucenie'));
    fireEvent.change(reason(), { target: { value: 'wystarczająco długi powód' } });
    fireEvent.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('Zgłoszenie jest zamknięte');
    expect(onDecided).not.toHaveBeenCalled();
  });

  it('closes on Anuluj and on Escape without any request', () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Dialog', () => {
  it('is a labelled modal that focuses its first control and traps Tab', () => {
    render(
      <Dialog title="Tytuł" onClose={vi.fn()}>
        <button>pierwszy</button>
        <button>drugi</button>
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Tytuł' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const buttons = screen.getAllByRole('button');
    const last = buttons.at(-1)!;
    last.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(buttons[0]);
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });
});
