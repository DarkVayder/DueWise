'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/app', label: 'Dashboard', exact: true },
  { href: '/app/investigations', label: 'Investigations' },
  { href: '/app/compare', label: 'Compare' },
  { href: '/app/reports', label: 'Reports' },
  { href: '/app/workspaces', label: 'Workspaces' },
  { href: '/app/settings', label: 'Settings' },
];

export function AppNav({ orientation = 'vertical' }: { orientation?: 'vertical' | 'horizontal' }) {
  const pathname = usePathname();
  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label="Main"
      className={cn(
        orientation === 'vertical'
          ? 'flex flex-col gap-0.5'
          : 'flex gap-1 overflow-x-auto px-4 py-2',
      )}
    >
      {ITEMS.map((item) => {
        const active = isActive(item.href, item.exact);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors',
              active
                ? 'bg-accent-soft font-medium text-accent'
                : 'text-muted hover:bg-surface-muted hover:text-foreground',
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
