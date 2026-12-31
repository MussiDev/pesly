'use client';

import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { useRouter } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { useApiClient } from '@/lib/api-client-provider';
import { isOffline } from '@/lib/connectivity';
import { formatDateTime } from '@/lib/format-amount';
import { readSessionPointer } from '@/lib/local-store/session-pointer';
import { buildQueueItems } from '../attention/attention-items';
import { useQueueAttention } from '../attention/use-queue-attention';
import { DashboardFrame, DashboardScreen } from '../components/dashboard-screen';
import { FlowPanel, GoalPanel, ExchangePanel, RecentPanel } from './dashboard-extras';
import { GroupNames } from './group-names';
import { DashboardSkeleton } from '../components/dashboard-skeleton';
import { toDashboardView } from '../contract/dashboard-adapter';
import type { DashboardView } from '../dashboard-view';
import { forgetDashboard, recallDashboard, rememberDashboard } from './dashboard-session-cache';

type DashboardState =
  | { kind: 'loading' }
  | { kind: 'failed'; retrying: boolean }
  | { kind: 'offline-empty'; retrying: boolean }
  | {
      kind: 'ready';
      view: DashboardView;
      /** When the figures were read, if they come from the device because there is no connection. */
      savedAt: string | undefined;
    };

/**
 * Financial data lives in React state, the session memory and the person's own database on the device,
 * never in the service worker's cache. Supplemental panels load only when they enter the viewport.
 */
export function DashboardContainer() {
  const api = useApiClient();
  const router = useRouter();
  const t = useTranslations('dashboard');
  const locale = useLocale() as Locale;
  const timeZone = useTimeZone() ?? 'UTC';
  const otherLabel = t('categories.other');
  const uncategorizedLabel = t('categories.uncategorized');
  const queue = useQueueAttention();
  const [state, setState] = useState<DashboardState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    // A function, not the variable: TypeScript would narrow `active` to `true` across the await.
    const isActive = () => active;
    void (async () => {
      const dashboard = await api.getDashboard();
      if (!isActive()) return;
      if (!dashboard.ok && dashboard.code === 'UNAUTHENTICATED') {
        void forgetDashboard(readSessionPointer()?.userId);
        router.replace('/sign-in');
        return;
      }
      const userId = readSessionPointer()?.userId;
      if (!dashboard.ok) {
        if (dashboard.code === 'NETWORK' && isOffline()) {
          // Only the same user id gets its earlier answers back, and only while offline (D6).
          const remembered = userId === undefined ? undefined : await recallDashboard(userId);
          if (!isActive()) return;
          setState(
            remembered === undefined
              ? { kind: 'offline-empty', retrying: false }
              : {
                  kind: 'ready',
                  view: toDashboardView(remembered.dashboard, {
                    locale,
                    otherLabel,
                    uncategorizedLabel,
                  }),
                  savedAt: remembered.savedAt,
                },
          );
          return;
        }
        setState({ kind: 'failed', retrying: false });
        return;
      }
      if (userId !== undefined) rememberDashboard(userId, dashboard.data);
      setState({
        kind: 'ready',
        view: toDashboardView(dashboard.data, { locale, otherLabel, uncategorizedLabel }),
        savedAt: undefined,
      });
    })();
    return () => {
      active = false;
    };
  }, [api, router, locale, otherLabel, uncategorizedLabel, attempt]);

  const retry = useCallback(() => {
    // Single-flight: the state stays on screen with its retry button disabled while the request
    // is in flight.
    setState((current) =>
      current.kind === 'failed' || current.kind === 'offline-empty'
        ? { ...current, retrying: true }
        : { kind: 'loading' },
    );
    setAttempt((value) => value + 1);
  }, []);

  const queueItems = useMemo(() => buildQueueItems(queue.queue), [queue.queue]);

  if (state.kind === 'loading' || !queue.ready) return <DashboardSkeleton />;

  if (state.kind === 'failed' || state.kind === 'offline-empty') {
    return (
      <DashboardFrame>
        <ErrorState
          title={t(state.kind === 'failed' ? 'states.error' : 'states.offline')}
          retryLabel={t('states.retry')}
          retrying={state.retrying}
          onRetry={retry}
        />
      </DashboardFrame>
    );
  }

  return (
    <>
      {state.savedAt !== undefined ? (
        <Alert role="status" className="mb-4">
          <AlertDescription>
            {t('states.outOfDate', { date: formatDateTime(state.savedAt, timeZone, locale) })}
          </AlertDescription>
          <div className="col-start-2 mt-3">
            <Button variant="outline" size="sm" onClick={retry}>
              {t('states.retry')}
            </Button>
          </div>
        </Alert>
      ) : null}
      <DashboardScreen
        locale={locale}
        view={state.view}
        queue={queueItems}
        groupNames={state.savedAt === undefined ? <GroupNames /> : null}
        additions={
          state.savedAt !== undefined
            ? {}
            : {
                goal: <GoalPanel view={state.view} locale={locale} />,
                flow: <FlowPanel today={state.view.today} locale={locale} />,
                recent: <RecentPanel locale={locale} />,
                exchange: <ExchangePanel rate={state.view.rate} locale={locale} />,
              }
        }
      />
    </>
  );
}
