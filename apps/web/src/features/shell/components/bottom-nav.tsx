'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import {
  HOME_ITEM,
  isActiveInBottomNav,
  isTaskPath,
  MONEY_ITEM,
  MORE_ITEM,
  MOVEMENTS_ITEM,
  type NavItem,
} from '../nav-items';
import { AddSheetContainer } from '../containers/add-sheet-container';

export interface BottomNavProps {
  /** The current path without the locale; marks its destination. */
  currentPath?: string;
}

// The add action sits between the two halves so it stays centered and reachable by thumb.
const BEFORE_ADD: readonly NavItem[] = [HOME_ITEM, MOVEMENTS_ITEM];
const AFTER_ADD: readonly NavItem[] = [MONEY_ITEM, MORE_ITEM];

/**
 * The flat bar below 1024 px, with the raised add action; the side menu takes over from 1024 px. The landmark spans
 * the width and lets taps through, so only the pill itself catches them.
 */
export function BottomNav({ currentPath }: BottomNavProps) {
  const t = useTranslations('app.nav');
  const [adding, setAdding] = useState(false);
  if (isTaskPath(currentPath)) return null;

  function destination(item: NavItem) {
    const active = isActiveInBottomNav(item, currentPath);
    const Icon = item.icon;
    return (
      <li key={item.href} className="min-w-0">
        <Link
          href={item.href}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex h-14 min-w-0 flex-col items-center justify-center gap-1 text-nav font-medium text-muted-foreground transition-colors outline-none active:text-foreground motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring short:h-11',
            active && 'font-bold text-accent-foreground',
          )}
        >
          <span
            className={cn(
              'flex h-7.5 w-14 max-w-full items-center justify-center rounded-pill transition-colors motion-reduce:transition-none',
              active && 'bg-accent',
            )}
          >
            <Icon aria-hidden className="size-5.5 shrink-0" />
          </span>
          <span className="min-w-0 max-w-full truncate short:sr-only">{t(item.labelKey)}</span>
        </Link>
      </li>
    );
  }

  return (
    <>
      <nav
        data-slot="bottom-nav"
        aria-label={t('label')}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 pb-safe desk:hidden"
      >
        <ul className="pointer-events-auto grid grid-cols-5 items-start border-t bg-card px-2 pt-1.5 pb-2 short:items-center short:py-0.5">
          {BEFORE_ADD.map(destination)}
          <li className="flex justify-center">
            <button
              type="button"
              aria-label={t('addMovement')}
              aria-haspopup="dialog"
              aria-expanded={adding}
              onClick={() => {
                setAdding(true);
              }}
              className="-mt-5.5 inline-flex size-15 items-center justify-center rounded-pill bg-primary text-primary-foreground ring-4 ring-background transition-[color,background-color,transform] outline-none hover:bg-primary/90 active:bg-primary/80 motion-safe:active:scale-95 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background short:mt-0 short:size-11"
            >
              <Plus aria-hidden className="size-6.5" />
            </button>
          </li>
          {AFTER_ADD.map(destination)}
        </ul>
      </nav>
      {/* Outside the bar: its landmark lets taps through, and the sheet must catch them. */}
      <AddSheetContainer
        open={adding}
        onClose={() => {
          setAdding(false);
        }}
      />
    </>
  );
}
