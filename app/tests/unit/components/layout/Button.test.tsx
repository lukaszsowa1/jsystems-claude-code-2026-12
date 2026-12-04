// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Button } from '@/components/ui/Button';

afterEach(cleanup);

describe('Button (ADR-003 3.7)', () => {
  it('primary is maroon with white bold text on a pill', () => {
    render(<Button>Wyślij</Button>);
    const button = screen.getByRole('button', { name: 'Wyślij' });
    expect(button).toHaveClass('bg-brand-primary', 'text-white', 'font-bold', 'rounded-(--radius-full)');
    expect(button).toHaveClass('px-7', 'py-3');
  });

  it('outline is a small maroon-text button with the subtle brand border', () => {
    render(<Button variant="outline">Zmień</Button>);
    const button = screen.getByRole('button', { name: 'Zmień' });
    expect(button).toHaveClass('text-brand-primary', 'border', 'border-border-brand-subtle', 'text-sm', 'font-bold');
    expect(button).not.toHaveClass('bg-brand-primary');
  });

  it('disabled sets the disabled attribute and the disabled styles', () => {
    render(<Button disabled>Przeanalizuj zgłoszenie</Button>);
    const button = screen.getByRole('button', { name: 'Przeanalizuj zgłoszenie' });
    expect(button).toBeDisabled();
    expect(button).toHaveClass('disabled:opacity-50');
  });

  it('loading disables the button and shows a labelled spinner', () => {
    render(<Button loading>Analiza</Button>);
    const button = screen.getByRole('button', { name: /Analiza/ });
    expect(button).toBeDisabled();
    expect(screen.getByRole('status', { name: 'Ładowanie' })).toBeInTheDocument();
  });
});
