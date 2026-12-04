// @vitest-environment jsdom
// T23: decision panel sections (PRD 9.3, AC-19, AC-26, AC-28, AC-33, AC-35, AC-38, AC-43; ADR-003 3.5). The data comes from
// real GET /api/cases/{id} captures (tests/fixtures/api/case-*.json); `fetch` is stubbed only for our own endpoints.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DecisionPanel } from '@/components/decision-panel/DecisionPanel';
import type { CaseViewData } from '@/components/case-view/types';
import agentDone from '../../../fixtures/api/case-agent-done.json';
import closed from '../../../fixtures/api/case-closed.json';
import decisionOk from '../../../fixtures/api/decision-confirm-ok.json';
import stepJevOk from '../../../fixtures/api/step-jev-ok.json';

const OPEN = agentDone.body as unknown as CaseViewData;
const CLOSED = closed.body as unknown as CaseViewData;
const clone = <T,>(v: T): T => structuredClone(v);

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

function setup(data: CaseViewData = OPEN, over: { agentUnavailable?: boolean } = {}) {
  const onRefresh = vi.fn(async () => {});
  const view = render(<DecisionPanel data={data} agentUnavailable={over.agentUnavailable ?? false} onRefresh={onRefresh} />);
  return { onRefresh, ...view };
}

describe('DecisionPanel sections', () => {
  it('shows the routing badge with its reasons (AC-33)', () => {
    setup();
    expect(screen.getByText('Wymaga weryfikacji przez człowieka')).toBeInTheDocument();
    expect(screen.getByText('niska pewność: Dopasowanie znanego problemu')).toBeInTheDocument();
  });

  it('shows the current proposal in Polish with both actions (AC-35)', () => {
    setup();
    const section = screen.getByRole('region', { name: 'Aktualna propozycja' });
    expect(within(section).getByText('Uznanie')).toBeInTheDocument();
    expect(within(section).getByText('Wymiana baterii lub urządzenia')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Zatwierdź' })).toBeEnabled();
    expect(within(section).getByRole('button', { name: 'Zmień decyzję' })).toBeEnabled();
  });

  it('disables Zatwierdź without a proposal decision and when the agent is unavailable, keeping Zmień decyzję', () => {
    const noProposal = clone(OPEN);
    noProposal.proposals = [];
    const first = setup(noProposal);
    expect(screen.getByRole('button', { name: 'Zatwierdź' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Zmień decyzję' })).toBeEnabled();
    first.unmount();
    setup(OPEN, { agentUnavailable: true });
    expect(screen.getByRole('button', { name: 'Zatwierdź' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Zmień decyzję' })).toBeEnabled();
  });

  it('lists every rule result with its Polish label and the known issue with card, classification and date condition', () => {
    setup();
    const section = screen.getByRole('region', { name: 'Wyniki reguł' });
    for (const item of OPEN.ruleResults.latest.results.items) expect(within(section).getByText(item.labelPl)).toBeInTheDocument();
    expect(within(section).getByText('Karta: nexon-x15.md')).toBeInTheDocument();
    expect(within(section).getByText('kwalifikuje się')).toBeInTheDocument();
    expect(within(section).getByText(/kupiono od 2025-10-01 — warunek spełniony/)).toBeInTheDocument();
  });

  it('shows the missing-card text when the product has no card', () => {
    const noCard = clone(OPEN);
    noCard.ruleResults.latest.results.derived.productCard = 'absent';
    noCard.ruleResults.latest.results.knownIssues = [];
    setup(noCard);
    expect(screen.getByText('brak karty produktu — brak danych o znanych problemach')).toBeInTheDocument();
  });

  it('shows four Jev rows with value, percentage, threshold and the low-confidence chip', () => {
    setup();
    const section = screen.getByRole('region', { name: 'Ocena Jev' });
    expect(within(section).getAllByRole('listitem')).toHaveLength(4);
    expect(within(section).getByText('Dopasowanie znanego problemu')).toBeInTheDocument();
    expect(within(section).getByText('92%')).toBeInTheDocument();
    expect(within(section).getAllByText(/próg 80%/)).toHaveLength(4);
    // known_issue_match (50%) and next_step (40%) are below the 80% threshold.
    expect(within(section).getAllByText('niska pewność')).toHaveLength(2);
  });

  it('re-runs Jev and refreshes the case', async () => {
    fetchMock.mockResolvedValue(json(stepJevOk.body));
    const { onRefresh } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Ponów ocenę Jev' }));
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/cases/3/steps/jev', expect.objectContaining({ method: 'POST' }));
  });

  it('shows the photo thumbnail, opens an enlarged dialog and lists the image analysis as a definition list', () => {
    setup();
    const section = screen.getByRole('region', { name: 'Zdjęcie' });
    const thumb = within(section).getByRole('img');
    expect(thumb).toHaveAttribute('src', '/api/cases/3/image');
    fireEvent.click(within(section).getByRole('button', { name: /Powiększ zdjęcie/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/api/cases/3/image');
    expect(section.querySelector('dl')).not.toBeNull();
    expect(within(section).getByText('Uszkodzenie widoczne')).toBeInTheDocument();
  });

  it('warns when a hard rule overrides a different Jev recommendation, with the exact text (AC-28)', () => {
    const hard = clone(OPEN);
    hard.policyOutcome!.outcome = { ...hard.policyOutcome!.outcome, decision: 'reject', outcome: 'none', hard: true, appliedRuleIds: ['R5'] };
    setup(hard);
    const section = screen.getByRole('region', { name: 'Ostrzeżenia' });
    expect(within(section).getByText('Reguła nadrzędna: R5; Jev rekomendował: Uznanie')).toBeInTheDocument();
  });

  it('shows no conflict warning when the hard rule and Jev agree', () => {
    const hard = clone(OPEN);
    hard.policyOutcome!.outcome = { ...hard.policyOutcome!.outcome, decision: 'accept', hard: true, appliedRuleIds: ['R5'] };
    setup(hard);
    expect(screen.queryByText(/Reguła nadrzędna/)).toBeNull();
  });

  it('shows order-data warnings', () => {
    const warned = clone(OPEN);
    warned.ruleResults.latest.facts.orderWarnings = [{ field: 'model', formValue: 'Nexon X15', orderValue: 'Nexon X15 Creator' }];
    setup(warned);
    expect(within(screen.getByRole('region', { name: 'Ostrzeżenia' })).getByText(/Nexon X15 Creator/)).toBeInTheDocument();
  });

  it('keeps the proposal history collapsed by default', () => {
    setup();
    const details = screen.getByText('Historia propozycji').closest('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
  });

  it('shows the case facts and opens the correction dialog from Popraw dane', () => {
    setup();
    const section = screen.getByRole('region', { name: 'Dane sprawy' });
    expect(within(section).getByText('Katarzyna Fernandez')).toBeInTheDocument();
    fireEvent.click(within(section).getByRole('button', { name: 'Popraw dane' }));
    expect(screen.getByRole('dialog', { name: 'Popraw dane sprawy' })).toBeInTheDocument();
  });
});

describe('DecisionPanel confirm', () => {
  it('confirms with one click, shows a spinner while waiting and refreshes the case', async () => {
    let release!: () => void;
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (release = () => resolve(json(decisionOk.body)))));
    const { onRefresh } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Zatwierdź' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/cases/3/decision');
    expect(JSON.parse(init.body as string)).toEqual({ action: 'confirm' });
    expect(screen.getByRole('button', { name: /Zatwierdź/ })).toBeDisabled();
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
    release();
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
  });

  it('shows an alert and keeps the case open when the decision fails', async () => {
    fetchMock.mockResolvedValue(json({ error: { code: 'NO_PROPOSAL', message: 'Brak propozycji decyzji do zatwierdzenia' } }, 409));
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Zatwierdź' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Brak propozycji decyzji do zatwierdzenia');
  });
});

describe('DecisionPanel outdated proposal', () => {
  it('shows the Polish message for 409 PROPOSAL_OUTDATED, refreshes and keeps Zmień decyzję available', async () => {
    fetchMock.mockResolvedValue(json({ error: { code: 'PROPOSAL_OUTDATED', message: 'Propozycja jest nieaktualna — przejrzyj nową propozycję' } }, 409));
    const { onRefresh } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Zatwierdź' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Propozycja jest nieaktualna — przejrzyj nową propozycję');
    expect(onRefresh).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Zmień decyzję' })).toBeEnabled();
  });
});

describe('DecisionPanel closed case (AC-43)', () => {
  it('disables every mutating control', () => {
    setup(CLOSED);
    for (const name of ['Zatwierdź', 'Zmień decyzję', 'Ponów ocenę Jev', 'Popraw dane']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
  });
});
