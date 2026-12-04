// Shared header (PRD 9, ADR-003 3.1): dark bar, white logo, navigation, business-date chip.
import Image from 'next/image';
import Link from 'next/link';
import { t } from '@/lib/messages-pl';
import { Chip } from '@/components/ui/Chip';
import { NavLink } from './NavLink';

// Navigation labels are not in lib/messages-pl.ts yet; they are kept here and listed in the T19 hand-off.
const NAV_ITEMS = [
  { href: '/', label: 'Nowe zgłoszenie' },
  { href: '/cases', label: 'Zgłoszenia' },
] as const;

export function Header({ businessDate }: { businessDate: string }) {
  return (
    <header className="bg-background-darker text-text-on-dark">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-(--radius-full) focus:bg-background-default focus:px-4 focus:py-2 focus:text-brand-primary"
      >
        Przejdź do treści
      </a>
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-5">
        <div className="flex items-center gap-10">
          <Link href="/" className="inline-block">
            <Image src="/logo-white.svg" alt="JSystems" width={144} height={45} unoptimized priority />
          </Link>
          <nav aria-label="Główna nawigacja">
            <ul className="flex items-center gap-6">
              {NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <NavLink href={item.href}>{item.label}</NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <Chip>{t.BUSINESS_DATE_CHIP(businessDate)}</Chip>
      </div>
    </header>
  );
}
