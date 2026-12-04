'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Header navigation item. Active: white bold text with a maroon underline (ADR-003 3.7). */
export function NavLink({ href, children }: { href: string; children: string }) {
  const pathname = usePathname();
  const active = pathname === href;
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`inline-block border-b-2 px-1 py-2 text-lg transition-colors ${
        active ? 'border-brand-primary font-bold text-text-on-dark' : 'border-transparent font-medium text-text-on-dark-secondary hover:text-text-on-dark'
      }`}
    >
      {children}
    </Link>
  );
}
