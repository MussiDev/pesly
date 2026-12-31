'use client';

import { ChevronRight, Plus, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { BrandMark } from '@/components/ui/brand-mark';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import {
  isActiveInBottomNav,
  isActivePath,
  MONEY_ITEM,
  PLAN_ITEMS,
  PRIMARY_ITEMS,
  SETTINGS_ITEMS,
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
            'flex h-10 items-center gap-3 rounded-xl px-3 text-small font-medium text-foreground transition-colors outline-none motion-reduce:transition-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring',
            active && 'bg-card text-card-foreground shadow-xs',
          )}
        >
          <Icon aria-hidden className="size-5 shrink-0" />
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
        className="sticky top-0 hidden h-dvh w-62 shrink-0 flex-col gap-3 overflow-y-auto bg-card bg-linear-to-b from-surface to-background px-4 py-4 desk:flex"
      >
        <p className="flex items-center gap-2.5 px-2 py-1 text-heading font-bold tracking-tight">
          <BrandMark className="size-8" />
          {t('brand')}
        </p>
        <Link
          href="/settings/profile"
          className="flex min-w-0 items-center gap-3 rounded-xl bg-card p-3 shadow-xs"
        >
          <span aria-hidden className="fynix-avatar">
            {profileName?.slice(0, 1).toUpperCase() ?? <UserRound />}
          </span>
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
          className={cn(buttonVariants({ variant: 'default' }), 'h-12 w-full font-bold')}
        >
          <Plus aria-hidden />
          {tNav('addMovement')}
        </button>
        <ul className="grid gap-0.5">{PRIMARY_ITEMS.map(destination)}</ul>
        <div className="grid gap-0.5">
          <p className="px-3 pb-1.5 text-caption font-semibold text-muted-foreground">
            {tNav('plan')}
          </p>
          <ul className="grid gap-0.5">{PLAN_ITEMS.map(destination)}</ul>
        </div>
        <div className="flex-1" />
        <div className="grid gap-2">
          <ul className="grid gap-0.5">{SETTINGS_ITEMS.slice(0, 1).map(destination)}</ul>
          <ul className="flex justify-around">
            {SETTINGS_ITEMS.slice(1).map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    className="grid size-11 place-items-center rounded-lg hover:bg-card"
                    href={item.href}
                    title={tNav(item.labelKey)}
                    aria-label={tNav(item.labelKey)}
                    aria-current={isActivePath(item.href, currentPath) ? 'page' : undefined}
                  >
                    <Icon aria-hidden className="size-5" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
        <div data-slot="top-nav-footer" className="flex items-center gap-2">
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
