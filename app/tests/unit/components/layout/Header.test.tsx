// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Header } from '@/components/layout/Header';

afterEach(cleanup);

describe('Header (PRD 9, ADR-003 3.1)', () => {
  it('renders the JSystems logo', () => {
    render(<Header businessDate="2026-07-01" />);
    expect(screen.getByAltText('JSystems')).toBeInTheDocument();
  });

  it('renders the labelled navigation with both links', () => {
    render(<Header businessDate="2026-07-01" />);
    const nav = screen.getByRole('navigation', { name: 'Główna nawigacja' });
    expect(within(nav).getByRole('link', { name: 'Nowe zgłoszenie' })).toHaveAttribute('href', '/');
    expect(within(nav).getByRole('link', { name: 'Zgłoszenia' })).toHaveAttribute('href', '/cases');
  });

  it('shows the business-date chip with the exact text', () => {
    render(<Header businessDate="2026-07-01" />);
    expect(screen.getByText('Data biznesowa: 2026-07-01', { exact: true })).toBeInTheDocument();
  });

  it('offers a skip link to the main content', () => {
    render(<Header businessDate="2026-07-01" />);
    expect(screen.getByRole('link', { name: 'Przejdź do treści' })).toHaveAttribute('href', '#content');
  });
});
