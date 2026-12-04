// Routing and status badges. Colour is never the only signal: each tone has an icon and text (ADR-003 3.7).
import type { ReactNode } from 'react';

export type BadgeTone = 'success' | 'warning' | 'info' | 'error';

const TONES: Record<BadgeTone, { classes: string; icon: string }> = {
  success: { classes: 'bg-background-success-subtle text-brand-success', icon: '✓' },
  warning: { classes: 'bg-background-warning-subtle text-brand-warning', icon: '!' },
  info: { classes: 'bg-background-info-subtle text-brand-info', icon: 'i' },
  error: { classes: 'bg-background-default border border-brand-error text-brand-error', icon: '✕' },
};

export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  const { classes, icon } = TONES[tone];
  return (
    <span className={`inline-flex items-center gap-2 rounded-xs px-2 py-1 text-sm font-bold ${classes}`}>
      <span aria-hidden="true">{icon}</span>
      {children}
    </span>
  );
}
