'use client';

import { Plus } from 'lucide-react';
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
  currentPath?: string;
  signingOut: boolean;
  onSignOut: () => void;
}

/**
 * The side menu from 1024 px; below it the bottom bar and the More page take over. It keeps the
 * `top-nav` slot name the shell tests and e2e flows already target.
 */
export function TopNav({ currentPath, signingOut, onSignOut }: TopNavProps) {
  const t = useTranslations('app');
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
            'flex h-11 items-center gap-3 rounded-xl px-3 text-small font-medium text-foreground transition-colors outline-none motion-reduce:transition-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring',
            active && 'bg-accent font-bold text-accent-foreground hover:bg-accent',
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
        className="sticky top-0 hidden h-dvh w-66 shrink-0 flex-col gap-5 overflow-y-auto border-r bg-card px-4 py-5 desk:flex"
      >
        <p className="flex items-center gap-2.5 px-2 py-1 text-heading font-bold tracking-tight">
          <BrandMark className="size-8" />
          {t('brand')}
        </p>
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
        <ul className="grid gap-0.5">{SETTINGS_ITEMS.map(destination)}</ul>
        <div data-slot="top-nav-footer" className="grid gap-2 rounded-2xl bg-surface p-3">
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
