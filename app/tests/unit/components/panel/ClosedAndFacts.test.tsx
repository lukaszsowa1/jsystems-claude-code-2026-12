// @vitest-environment jsdom
// T23: closed banner (AC-43) and facts dialog (PRD 4.10, AC-38). `fetch` is stubbed only for our own facts endpoint.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClosedBanner } from '@/components/decision-panel/ClosedBanner';
import { FactsDialog } from '@/components/decision-panel/FactsDialog';
import type { CaseViewData } from '@/components/case-view/types';
import closed from '../../../fixtures/api/case-closed.json';

const CLOSED = closed.body as unknown as CaseViewData;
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

describe('ClosedBanner', () => {
  it('shows the AI decision with source and timestamp (no reason)', () => {
    render(<ClosedBanner finalDecision={CLOSED.finalDecision!} />);
    expect(screen.getByRole('status')).toHaveTextContent('Decyzja ostateczna: Uznanie · Źródło: AI · 04.12.2026 11:11');
    expect(screen.getByRole('status').textContent).not.toContain('Powód');
  });

  it('shows the override reason for a human decision', () => {
    render(
      <ClosedBanner
        finalDecision={{ decision: 'partial_refund', source: 'human', overrideReason: 'Klient zgodził się na część kwoty', decidedAt: '2026-12-04T10:11:47.443Z' }}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Decyzja ostateczna: Częściowy zwrot · Źródło: pracownik · 04.12.2026 11:11 · Powód: Klient zgodził się na część kwoty',
    );
  });
});

describe('FactsDialog', () => {
  const facts = CLOSED.case.facts;
  const setup = () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    render(<FactsDialog caseId={3} purchaseDate="2026-06-22" orderNumber="4884" productId={facts.productId} onClose={onClose} onSaved={onSaved} />);
    return { onClose, onSaved };
  };

  it('sends only the changed fields to PATCH /facts and reports success', async () => {
    fetchMock.mockResolvedValue(json({ ruleResults: {}, orderWarnings: [], policyOutcome: {} }));
    const { onSaved } = setup();
    fireEvent.change(screen.getByLabelText('Data zakupu'), { target: { value: '2026-05-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz dane' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'PATCH') as [string, RequestInit];
    expect(url).toBe('/api/cases/3/facts');
    expect(JSON.parse(init.body as string)).toEqual({ purchaseDate: '2026-05-01' });
  });

  it('disables saving until something changed', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Zapisz dane' })).toBeDisabled();
  });

  it('shows the field errors returned by the server', async () => {
    fetchMock.mockResolvedValue(
      json({ error: { code: 'VALIDATION_FAILED', message: 'Dane zawierają błędy', fields: { purchaseDate: 'Data zakupu nie może być późniejsza niż data bieżąca (2026-07-01)' } } }, 400),
    );
    const { onSaved } = setup();
    fireEvent.change(screen.getByLabelText('Data zakupu'), { target: { value: '2027-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz dane' }));
    expect(await screen.findByText('Data zakupu nie może być późniejsza niż data bieżąca (2026-07-01)')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('closes on Anuluj', () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(onClose).toHaveBeenCalled();
  });
});
