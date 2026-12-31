'use client';

import { Bell, ChevronLeft, CloudUpload, Search, WifiOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { HideAmountsButton } from '@/components/hide-amounts-button';
import { BrandMark } from '@/components/ui/brand-mark';
import { InitialAvatar } from '@/components/ui/initial-avatar';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import {
  backButtonVisibility,
  offersHideAmounts,
  parentRoute,
  type ParentRoute,
} from '../nav-items';

export interface TopBarProps {
  online: boolean;
  /** Changes kept on this device that wait to be sent. */
  pending: number;
  /** The current path without the locale; decides whether a back button shows. */
  profileName?: string | undefined;
  currentPath?: string | undefined;
  /** The notices link with its unread badge; without it the bell stays a disabled placeholder. */
  notices?: ReactNode;
  /** Searches the movements; without it the bar has no search box. */
  onSearch?: ((query: string) => void) | undefined;
}

/**
 * NorteAR's "‹ Parent" link: names the page it goes to, and always goes to the page above, never
 * through the history (a page opened from a notification still has somewhere to go).
 */
function BackLink({ parent, desk }: { parent: ParentRoute; desk: boolean }) {
  const t = useTranslations('app.topBar');

  return (
    <Link
      href={parent.href}
      aria-label={t('backTo', { page: t(`parents.${parent.labelKey}`) })}
      className={cn(
        'mr-auto -ml-1 inline-flex min-h-11 min-w-0 items-center gap-0.5 rounded-md pr-2 text-body font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring',
        !desk && 'desk:hidden',
      )}
    >
      <ChevronLeft aria-hidden className="size-5 shrink-0" />
      <span className="truncate">{t(`parents.${parent.labelKey}`)}</span>
    </Link>
  );
}

/** The strip above every page: how in sync the device is, and the notifications entry point. */
export function TopBar({
  profileName,
  online,
  pending,
  currentPath,
  notices,
  onSearch,
}: TopBarProps) {
  const t = useTranslations('app.topBar');
  const labels = useTranslations('fynix');
  const tApp = useTranslations('app');
  const back = backButtonVisibility(currentPath);
  const parent = parentRoute(currentPath);
  const waiting = online && pending > 0;
  const Icon = online ? CloudUpload : WifiOff;

  return (
    <div
      data-slot="top-bar"
      className="sticky top-0 z-30 mx-auto flex w-full max-w-7xl items-center justify-end gap-1 bg-background px-3 py-2.5 sm:gap-2 md:px-6 short:static desk:pt-4 desk:pb-1"
    >
      {parent !== undefined && (back.compact || back.desk) ? (
        <BackLink parent={parent} desk={back.desk} />
      ) : null}
      {/* Home has no page above it: the brand takes that place below `desk` (the side menu carries
          it from there), so the balance starts one row higher. */}
      {currentPath === '/' ? (
        <p
          data-slot="top-bar-brand"
          className="mr-auto flex items-center gap-2 text-heading desk:hidden"
        >
          <BrandMark className="size-8" />
          {tApp('brand')}
        </p>
      ) : null}
      {currentPath === '/' ? (
        <span className="mr-auto hidden text-title desk:block">{tApp('nav.home')}</span>
      ) : null}
      {onSearch === undefined ? null : (
        <form
          role="search"
          className="hidden min-w-0 items-center gap-2 rounded-xl border bg-card px-3 focus-within:ring-2 focus-within:ring-ring desk:flex"
          onSubmit={(event) => {
            event.preventDefault();
            const q = event.currentTarget.querySelector('input')?.value.trim();
            if (q) onSearch(q);
          }}
        >
          <Search aria-hidden className="size-5 text-muted-foreground" />
          <input
            name="q"
            type="search"
            className="h-11 w-56 bg-transparent text-small outline-none placeholder:text-muted-foreground"
            aria-label={labels('search')}
            placeholder={labels('search')}
            maxLength={100}
            required
          />
        </form>
      )}
      {/* Being in sync is the normal state and says nothing: only a problem earns the pill. */}
      {online && !waiting ? (
        <p className="sr-only">{t('upToDate')}</p>
      ) : (
        <p className="inline-flex h-8 items-center gap-1.5 rounded-pill bg-warning/10 px-3 text-caption font-semibold whitespace-nowrap text-warning">
          <Icon aria-hidden className="size-3.5" />
          {!online ? t('offline') : t('pending', { count: pending })}
        </p>
      )}
      {offersHideAmounts(currentPath) ? <HideAmountsButton className="bg-card" /> : null}
      {notices ?? (
        <button
          type="button"
          disabled
          aria-label={t('notifications')}
          title={t('notificationsSoon')}
          className="flex size-11 items-center justify-center rounded-pill bg-card text-foreground disabled:opacity-70"
        >
          <Bell aria-hidden className="size-5" />
        </button>
      )}
      <Link
        href="/settings/profile"
        aria-label={labels('open')}
        className="hidden size-11 items-center justify-center rounded-pill outline-none focus-visible:ring-2 focus-visible:ring-ring desk:flex"
      >
        <InitialAvatar name={profileName} />
      </Link>
    </div>
  );
}
