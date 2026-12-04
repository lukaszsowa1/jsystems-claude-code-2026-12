import type { ButtonHTMLAttributes } from 'react';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'outline' | 'ghost';

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-(--radius-full) font-bold transition-colors ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand-primary px-7 py-3 text-md text-white hover:bg-brand-primary-hover',
  outline: 'border border-border-brand-subtle bg-transparent px-5 py-2 text-sm text-brand-primary hover:bg-background-primary-subtle',
  ghost: 'bg-transparent px-5 py-2 text-sm text-brand-primary hover:bg-background-primary-subtle',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
}

/** Pill button (ADR-003 3.7). `loading` disables the button and shows a Spinner. */
export function Button({ variant = 'primary', loading = false, disabled, className = '', children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${BASE} ${VARIANTS[variant]} ${className}`.trim()}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}
