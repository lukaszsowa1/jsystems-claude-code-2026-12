import type { HTMLAttributes } from 'react';

/** White card: 16 px radius, 1 px maroon-tint border, card shadow (ADR-003 3.7). */
export function Card({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={`rounded-lg border border-border-brand-subtle bg-background-default p-6 shadow-card ${className}`.trim()}
    />
  );
}
