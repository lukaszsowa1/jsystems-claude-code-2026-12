import type { ReactNode } from 'react';

/** Small translucent pill. Default is for dark surfaces such as the header. */
export function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-(--radius-full) bg-background-glass-strong px-3 py-1 text-sm font-medium text-text-on-dark">
      {children}
    </span>
  );
}
