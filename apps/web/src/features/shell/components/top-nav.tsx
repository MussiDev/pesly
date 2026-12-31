'use client';

import { ChevronRight, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { BrandMark } from '@/components/ui/brand-mark';
import { buttonVariants } from '@/components/ui/button';
import { InitialAvatar } from '@/components/ui/initial-avatar';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import {
  isActiveInBottomNav,
  isActivePath,
  MONEY_ITEM,
  PLAN_ITEMS,
  PRIMARY_ITEMS,
  SETTINGS_ITEM,
  type NavItem,
} from '../nav-items';
import { AddSheetContainer } from '../containers/add-sheet-container';
import { SignOutButton } from './sign-out-button';

export interface TopNavProps {
  /** The current path without the locale; marks its destination. */
  profileName?: string | undefined;
  currentPath?: string;
  signingOut: boolean;
  onSignOut: () => void;
}

/**
 * The side menu from 1024 px; below it the bottom bar and the More page take over. It keeps the
 * `top-nav` slot name the shell tests and e2e flows already target.
 */
export function TopNav({ profileName, currentPath, signingOut, onSignOut }: TopNavProps) {
  const t = useTranslations('app');
  const labels = useTranslations('fynix');
  const tNav = useTranslations('app.nav');
  const [adding, setAdding] = useState(false);

  function destination(item: NavItem) {
    // "My money" gathers accounts and cards, so it is current on their pages too.
    const active =
      item.href === MONEY_ITEM.href
        ? isActiveInBottomNav(item, currentPath)
        : isActivePath(item.href, currentPath);
    const Icon = item.icon;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex h-11 shrink-0 items-center gap-3 rounded-xl px-3 text-small text-foreground transition-colors outline-none motion-reduce:transition-none hover:bg-card/70 focus-visible:ring-2 focus-visible:ring-ring',
            active && 'bg-card font-medium text-card-foreground shadow-xs',
          )}
        >
          <Icon aria-hidden strokeWidth={1.6} className="size-5 shrink-0" />
          {tNav(item.labelKey)}
        </Link>
      </li>
    );
  }

  return (
    <>
      <nav
        data-slot="top-nav"
        aria-label={tNav('label')}
        className="sticky top-0 hidden h-dvh w-62 shrink-0 flex-col gap-3 overflow-y-auto bg-linear-to-b from-surface to-background px-4 py-3 desk:flex"
      >
        <p className="flex items-center gap-2.5 px-2 py-1 text-heading tracking-tight">
          <BrandMark className="size-8" />
          {t('brand')}
        </p>
        <Link
          href="/settings/profile"
          className="flex min-w-0 items-center gap-3 rounded-xl bg-card px-3 py-2 shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <InitialAvatar name={profileName} />
          <span className="min-w-0 flex-1 text-small">
            <span className="block truncate">{profileName ?? tNav('profile')}</span>
            <span className="text-caption text-muted-foreground">{labels('personal')}</span>
          </span>
          <ChevronRight aria-hidden className="size-4" />
        </Link>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={adding}
          onClick={() => {
            setAdding(true);
          }}
          className={cn(buttonVariants({ variant: 'default' }), 'w-full')}
        >
          <Plus aria-hidden />
          {tNav('addMovement')}
        </button>
        <ul className="grid">{PRIMARY_ITEMS.map(destination)}</ul>
        <div className="grid">
          <p className="px-3 pb-1 text-caption text-muted-foreground">{tNav('plan')}</p>
          <ul className="grid">{PLAN_ITEMS.map(destination)}</ul>
        </div>
        <ul className="mt-auto grid">{destination(SETTINGS_ITEM)}</ul>
        <div
          data-slot="top-nav-footer"
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1"
        >
          <div data-slot="top-nav-theme" className="min-w-0">
            <ThemeToggle iconOnly />
          </div>
          <div data-slot="top-nav-sign-out">
            <SignOutButton pending={signingOut} onSignOut={onSignOut} />
          </div>
        </div>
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
