'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import type { ApiErrorKey } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { isTaskPath } from '../nav-items';
import { BottomNav } from './bottom-nav';
import { SignOutAlert } from './sign-out-alert';
import { TopBar } from './top-bar';
import { TopNav } from './top-nav';
import { useLoadErrorText } from '@/lib/use-load-error-text';

export type ShellState =
  { kind: 'loading' } | { kind: 'ready' } | { kind: 'failed'; error: ApiErrorKey };

export interface AuthenticatedShellProps {
  state: ShellState;
  /** The current path without the locale, e.g. `/settings/security`; marks its nav link. */
  profileName?: string | undefined;
  currentPath?: string;
  signingOut: boolean;
  signOutError: ApiErrorKey | undefined;
  onRetry: () => void;
  onSignOut: () => void;
  /** What waits to be synced, shown above the page once the shell is ready. */
  syncStatus?: ReactNode;
  /** The warning before a sign out that would lose changes not yet synced. */
  signOutConfirmation?: ReactNode;
  /** The notices link with its unread badge, shown in the top bar. */
  notices?: ReactNode;
  /** Connection and queue state for the top bar; without it the bar shows "up to date". */
  connection?: { online: boolean; pending: number };
  /** Searches the movements from the top bar. */
  onSearch?: (query: string) => void;
  children: ReactNode;
}

/** The frame of the authenticated area: session check progress, its failure, or the app. */
export function AuthenticatedShell({
  state,
  profileName,
  currentPath,
  signingOut,
  signOutError,
  onRetry,
  onSignOut,
  syncStatus,
  signOutConfirmation,
  notices,
  connection = { online: true, pending: 0 },
  onSearch,
  children,
}: AuthenticatedShellProps) {
  const t = useTranslations('app');
  const tUi = useTranslations('ui');
  const loadErrorText = useLoadErrorText();

  if (state.kind === 'failed') {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center p-4">
        <ErrorState
          title={tUi('error.title')}
          description={loadErrorText(state.error)}
          retryLabel={t('retry')}
          onRetry={onRetry}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col desk:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-small focus:font-medium focus:text-primary-foreground"
      >
        {t('skipToContent')}
      </a>
      <TopNav
        profileName={profileName}
        currentPath={currentPath}
        signingOut={signingOut}
        onSignOut={onSignOut}
      />
      {/* The pages bring their own <main>; this wrapper is only the skip link's target. The bottom
          padding keeps the last element clear of the floating bar below md; a task page has no bar. */}
      <div
        id="main-content"
        tabIndex={-1}
        data-task={isTaskPath(currentPath) ? '' : undefined}
        className={cn(
          'flex min-w-0 flex-1 flex-col outline-none desk:pb-0',
          isTaskPath(currentPath) ? 'pb-safe' : 'pb-28 short:pb-16',
        )}
      >
        {state.kind === 'loading' ? (
          <div className="mx-auto grid w-full max-w-5xl content-start gap-6 p-4 desk:p-8">
            <p role="status" className="sr-only">
              {t('loading')}
            </p>
            <Skeleton className="h-8 w-1/2 max-w-xs" />
            <Skeleton className="h-40 w-full rounded-card" />
            <div className="grid grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-20 rounded-card" />
              ))}
            </div>
            <Skeleton className="h-48 w-full rounded-card" />
          </div>
        ) : (
          <>
            <TopBar
              profileName={profileName}
              online={connection.online}
              pending={connection.pending}
              currentPath={currentPath}
              notices={notices}
              onSearch={onSearch}
            />
            {signOutError ? (
              <div className="px-4 pt-4">
                <SignOutAlert error={signOutError} />
              </div>
            ) : null}
            {signOutConfirmation ? <div className="px-4 pt-4">{signOutConfirmation}</div> : null}
            {syncStatus}
            {children}
          </>
        )}
      </div>
      <BottomNav currentPath={currentPath} />
    </div>
  );
}
