'use client';

import type { DashboardResponse } from '@pesly/shared';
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
import { buildAttentionItems } from '../attention/attention-items';
import { useQueueAttention } from '../attention/use-queue-attention';
import { DashboardFrame, DashboardScreen } from '../components/dashboard-screen';
import { DashboardSkeleton } from '../components/dashboard-skeleton';
import { toDashboardView, toSeriesView } from '../contract/dashboard-adapter';
import type { DashboardView, SeriesView } from '../dashboard-view';
import { forgetDashboard, recallDashboard, rememberDashboard } from './dashboard-session-cache';

type SeriesData = SeriesView | null;

type DashboardState =
  | { kind: 'loading' }
  | { kind: 'failed'; retrying: boolean }
  | { kind: 'offline-empty'; retrying: boolean }
  | {
      kind: 'ready';
      /** The answer `view` was made from: what the device keeps. */
      raw: DashboardResponse;
      view: DashboardView;
      /** Null when the series request failed: the chart shows its own retry. */
      points: SeriesData;
      seriesRetrying: boolean;
      /** When the figures were read, if they come from the device because there is no connection. */
      savedAt: string | undefined;
    };

/**
 * Financial data lives in React state, the session memory and the person's own database on the device,
 * never in the service worker's cache. The dashboard and the net worth series leave together in one tick and nothing else is requested for figures (FR-18).
 */
export function DashboardContainer() {
  const api = useApiClient();
  const router = useRouter();
  const t = useTranslations('dashboard');
  const locale = useLocale() as Locale;
  const timeZone = useTimeZone() ?? 'UTC';
  const otherLabel = t('categories.other');
  const queue = useQueueAttention();
  const [state, setState] = useState<DashboardState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    // A function, not the variable: TypeScript would narrow `active` to `true` across the await.
    const isActive = () => active;
    void (async () => {
      const [dashboard, series] = await Promise.all([api.getDashboard(), api.getNetWorthSeries()]);
      if (!isActive()) return;
      const expired = [dashboard, series].some(
        (answer) => !answer.ok && answer.code === 'UNAUTHENTICATED',
      );
      if (expired) {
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
                  raw: remembered.dashboard,
                  view: toDashboardView(remembered.dashboard, { locale, otherLabel }),
                  points: remembered.series === null ? null : toSeriesView(remembered.series),
                  seriesRetrying: false,
                  savedAt: remembered.savedAt,
                },
          );
          return;
        }
        setState({ kind: 'failed', retrying: false });
        return;
      }
      const view = toDashboardView(dashboard.data, { locale, otherLabel });
      const points = series.ok ? toSeriesView(series.data) : null;
      if (userId !== undefined) {
        rememberDashboard(userId, {
          dashboard: dashboard.data,
          series: series.ok ? series.data : null,
        });
      }
      setState({
        kind: 'ready',
        raw: dashboard.data,
        view,
        points,
        seriesRetrying: false,
        savedAt: undefined,
      });
    })();
    return () => {
      active = false;
    };
  }, [api, router, locale, otherLabel, attempt]);

  const retry = useCallback(() => {
    // Single-flight: the state stays on screen with its retry button disabled while both requests
    // are in flight.
    setState((current) =>
      current.kind === 'failed' || current.kind === 'offline-empty'
        ? { ...current, retrying: true }
        : { kind: 'loading' },
    );
    setAttempt((value) => value + 1);
  }, []);

  const retrySeries = useCallback(() => {
    setState((current) =>
      current.kind === 'ready' ? { ...current, seriesRetrying: true } : current,
    );
    void (async () => {
      const series = await api.getNetWorthSeries();
      if (!series.ok && series.code === 'UNAUTHENTICATED') {
        void forgetDashboard(readSessionPointer()?.userId);
        router.replace('/sign-in');
        return;
      }
      const points = series.ok ? toSeriesView(series.data) : null;
      setState((current) => {
        if (current.kind !== 'ready') return current;
        if (series.ok && current.savedAt === undefined) {
          const userId = readSessionPointer()?.userId;
          if (userId !== undefined) {
            rememberDashboard(userId, { dashboard: current.raw, series: series.data });
          }
        }
        return { ...current, points, seriesRetrying: false };
      });
    })();
  }, [api, router]);

  const attention = useMemo(
    () => (state.kind === 'ready' ? buildAttentionItems(state.view.actions, queue.queue) : []),
    [state, queue.queue],
  );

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
        series={
          state.points === null
            ? { kind: 'failed', retrying: state.seriesRetrying, onRetry: retrySeries }
            : { kind: 'ready', currency: state.points.currency, points: state.points.points }
        }
        attention={attention}
      />
    </>
  );
}
