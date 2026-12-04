// @vitest-environment jsdom
// T21: processing view (PRD 4.1 steps 6-8, AC-44, ADR-003 3.3). Pure render tests: no fetch, no model calls.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProcessingView } from '@/components/pipeline-runner/ProcessingView';
import type { StepRows } from '@/components/case-view/types';

afterEach(cleanup);

const rows = (over: Partial<StepRows> = {}): StepRows => ({
  image_analysis: { status: 'pending' },
  jev: { status: 'pending' },
  agent: { status: 'pending' },
  ...over,
});

describe('ProcessingView', () => {
  it('shows the five rows in the agreed order', () => {
    render(<ProcessingView rows={rows()} onRetry={vi.fn()} onSkip={vi.fn()} />);
    const items = within(screen.getByRole('list')).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toHaveLength(5);
    expect(items[0]).toContain('Weryfikacja zamówienia');
    expect(items[1]).toContain('Analiza zdjęcia');
    expect(items[2]).toContain('Reguły');
    expect(items[3]).toContain('Ocena Jev');
    expect(items[4]).toContain('Propozycja decyzji');
  });

  it('marks the order and rules rows as done and announces progress politely', () => {
    const { container } = render(<ProcessingView rows={rows({ image_analysis: { status: 'running' } })} onRetry={vi.fn()} onSkip={vi.fn()} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('gotowe');
    expect(items[2]).toHaveTextContent('gotowe');
    expect(items[1]).toHaveTextContent('w toku');
    expect(items[3]).toHaveTextContent('oczekuje');
    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
  });

  it('shows a skipped step as skipped', () => {
    render(<ProcessingView rows={rows({ image_analysis: { status: 'skipped' } })} onRetry={vi.fn()} onSkip={vi.fn()} />);
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('pominięto');
  });

  it('shows the exact failure text, the reason and both buttons for a failed step, and wires them', () => {
    const onRetry = vi.fn();
    const onSkip = vi.fn();
    render(
      <ProcessingView
        rows={rows({
          image_analysis: { status: 'done' },
          jev: { status: 'failed', error: { code: 'UPSTREAM_TIMEOUT', message: 'Krok Ocena Jev nie powiódł się: przekroczono limit czasu' } },
        })}
        onRetry={onRetry}
        onSkip={onSkip}
      />,
    );
    const row = screen.getAllByRole('listitem')[3];
    expect(within(row).getByText('Krok Ocena Jev nie powiódł się')).toBeInTheDocument();
    expect(row).toHaveTextContent('przekroczono limit czasu');
    fireEvent.click(within(row).getByRole('button', { name: 'Ponów' }));
    expect(onRetry).toHaveBeenCalledWith('jev');
    fireEvent.click(within(row).getByRole('button', { name: 'Kontynuuj bez tego kroku' }));
    expect(onSkip).toHaveBeenCalledWith('jev');
  });

  it('does not repeat the title when the stored message has no extra reason', () => {
    render(
      <ProcessingView
        rows={rows({ agent: { status: 'failed', error: { code: 'UPSTREAM_TIMEOUT', message: 'Krok Propozycja decyzji nie powiódł się' } } })}
        onRetry={vi.fn()}
        onSkip={vi.fn()}
      />,
    );
    expect(screen.getAllByText('Krok Propozycja decyzji nie powiódł się')).toHaveLength(1);
  });

  it('disables the failure buttons while an action is in flight', () => {
    render(
      <ProcessingView
        rows={rows({ jev: { status: 'failed', error: { code: 'X', message: '' } } })}
        busy
        onRetry={vi.fn()}
        onSkip={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Ponów' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Kontynuuj bez tego kroku' })).toBeDisabled();
  });
});
