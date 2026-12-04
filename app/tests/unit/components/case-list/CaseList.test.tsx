// @vitest-environment jsdom
// Component tests for the case list (PRD 4.11, AC-49, PRD 9.4, ADR-003 3.6). Pure render tests: no fetch, no model calls.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaseList, type CaseListItem } from '@/components/case-list/CaseList';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const ROWS: CaseListItem[] = [
  {
    id: 7,
    caseNumber: 'HSD-000007',
    createdAt: '2026-12-04T13:05:00.000Z',
    type: 'complaint',
    productName: 'Laptop Nova 14',
    status: 'open',
    proposal: { version: 2, decision: 'accept', routing: 'ready' },
    finalDecision: null,
  },
  {
    id: 3,
    caseNumber: 'HSD-000003',
    createdAt: '2026-12-01T08:00:00.000Z',
    type: 'return',
    productName: 'Smartwatch Pulse',
    status: 'closed',
    proposal: { version: 1, decision: 'partial_refund', routing: 'human' },
    finalDecision: { decision: 'reject', source: 'human' },
  },
  {
    id: 2,
    caseNumber: 'HSD-000002',
    createdAt: '2026-11-30T10:00:00.000Z',
    type: 'complaint',
    productName: 'Router X',
    status: 'open',
    proposal: null,
    finalDecision: null,
  },
];

afterEach(cleanup);
beforeEach(() => push.mockClear());

describe('CaseList', () => {
  it('renders all 8 column headers in Polish', () => {
    render(<CaseList rows={ROWS} total={3} page={1} status="all" />);
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(headers).toEqual(['Nr', 'Utworzono', 'Typ', 'Produkt', 'Propozycja', 'Routing', 'Status', 'Decyzja ostateczna']);
  });

  it('renders Polish values: date and time, type, product, proposal, routing badge, status, final decision', () => {
    render(<CaseList rows={ROWS} total={3} page={1} status="all" />);
    const first = screen.getAllByRole('row')[1];
    const cells = within(first).getAllByRole('cell').map((td) => td.textContent);
    // The routing badge carries a decorative icon before its label, so only the label text is compared.
    expect(cells[5]).toContain('Gotowe do zatwierdzenia');
    expect(cells.filter((_, i) => i !== 5)).toEqual([
      'HSD-000007',
      '04.12.2026 14:05',
      'Reklamacja',
      'Laptop Nova 14',
      'Uznanie',
      'Otwarta',
      '—',
    ]);
    const second = screen.getAllByRole('row')[2];
    expect(within(second).getAllByRole('cell')[5].textContent).toContain('Wymaga weryfikacji przez człowieka');
    expect(within(second).getAllByRole('cell')[6].textContent).toBe('Zamknięta');
    expect(within(second).getAllByRole('cell')[7].textContent).toBe('Odrzucenie (pracownik)');
    const third = screen.getAllByRole('row')[3];
    expect(within(third).getAllByRole('cell')[4].textContent).toBe('—');
  });

  it('links each case number to /cases/{id} and navigates when the row is clicked', () => {
    render(<CaseList rows={ROWS} total={3} page={1} status="all" />);
    expect(screen.getByRole('link', { name: 'HSD-000003' }).getAttribute('href')).toBe('/cases/3');
    fireEvent.click(screen.getAllByRole('row')[2].querySelectorAll('td')[3]);
    expect(push).toHaveBeenCalledWith('/cases/3');
  });

  it('shows the exact empty-state text with a link to the new case form', () => {
    render(<CaseList rows={[]} total={0} page={1} status="all" />);
    expect(screen.getByText('Brak zgłoszeń. Utwórz pierwsze zgłoszenie.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Brak zgłoszeń. Utwórz pierwsze zgłoszenie.' }).getAttribute('href')).toBe('/');
  });

  it('renders filter pills as links that keep the status query', () => {
    render(<CaseList rows={ROWS} total={3} page={1} status="open" />);
    expect(screen.getByRole('link', { name: 'Wszystkie' }).getAttribute('href')).toBe('/cases?status=all');
    expect(screen.getByRole('link', { name: 'Otwarte' }).getAttribute('href')).toBe('/cases?status=open');
    expect(screen.getByRole('link', { name: 'Zamknięte' }).getAttribute('href')).toBe('/cases?status=closed');
    expect(screen.getByRole('link', { name: 'Otwarte' }).getAttribute('aria-current')).toBe('page');
  });

  it('shows the page X of Y indicator with previous and next links that keep the filter', () => {
    render(<CaseList rows={ROWS} total={120} page={2} status="closed" />);
    expect(screen.getByText('Strona 2 z 3')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Poprzednia' }).getAttribute('href')).toBe('/cases?status=closed&page=1');
    expect(screen.getByRole('link', { name: 'Następna' }).getAttribute('href')).toBe('/cases?status=closed&page=3');
  });

  it('disables pagination links at the first and last page', () => {
    const { rerender } = render(<CaseList rows={ROWS} total={120} page={1} status="all" />);
    expect(screen.queryByRole('link', { name: 'Poprzednia' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Następna' }).getAttribute('href')).toBe('/cases?status=all&page=2');
    rerender(<CaseList rows={ROWS} total={120} page={3} status="all" />);
    expect(screen.queryByRole('link', { name: 'Następna' })).toBeNull();
  });
});
