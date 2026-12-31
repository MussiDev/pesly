'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { DonutCentre, DonutChart } from '@/components/ui/donut-chart';
import { Panel } from '@/components/ui/panel';
import { CategoryVisual } from '@/features/categories/components/category-visual';
import { formatRingPercent, ringShares } from '@/lib/ring-shares';
import type { Locale } from '@/i18n/routing';
import { ReportFootnote, ReportPeriod } from '../components/report-meta';
import { ReportNotices } from '../components/report-notices';
import {
  FilterGoneAlert,
  RangeAlert,
  ReportEmpty,
  ReportError,
  ReportLoading,
  ReportOffline,
} from '../components/report-states';
import type { CategoriesView } from '../report-view';
import type { ReportState } from '../use-report';
import { CategoriesSkeleton } from './categories-skeleton';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

export interface CategoriesScreenProps {
  locale: Locale;
  state: ReportState<CategoriesView>;
  /** The filter bar, rendered by the container. */
  filters: ReactNode;
  /** An account or tag filter is active. */
  filtered: boolean;
  onRetry: () => void;
  /** Clears the dates. */
  onWiden: () => void;
  /** Clears the account and tag filters. */
  onReload: () => void;
}

/** Presentational: everything arrives as props; nothing is fetched here. */
export function CategoriesScreen({
  locale,
  state,
  filters,
  filtered,
  onRetry,
  onWiden,
  onReload,
}: CategoriesScreenProps) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('reports');

  let body: ReactNode = null;
  switch (state.status) {
    case 'loading':
      body = (
        <ReportLoading>
          <CategoriesSkeleton />
        </ReportLoading>
      );
      break;
    case 'failed':
      body = <ReportError retrying={state.retrying} onRetry={onRetry} />;
      break;
    case 'offline':
      body = <ReportOffline onRetry={onRetry} />;
      break;
    case 'filterGone':
      body = <FilterGoneAlert onReload={onReload} />;
      break;
    case 'badRange':
      // A local range problem is already worded next to the date fields.
      body = state.reason === 'server' ? <RangeAlert /> : null;
      break;
    case 'ready': {
      const view = state.data;
      const notices = (
        <ReportNotices
          unconvertedShares={view.unconvertedShareCount}
          unconvertedInstallments={view.unconvertedInstallmentCount}
          unconvertedRefunds={view.unconvertedRefundCount}
          filtered={filtered}
        />
      );
      if (view.total <= 0n) {
        body = (
          <>
            {notices}
            <ReportEmpty from={view.from} to={view.to} onWiden={onWiden} />
            {/* A card purchase due later is why a month can be empty: the note says so. */}
            <ReportFootnote cardPurchases />
          </>
        );
        break;
      }
      const total = formatMoney(view.total, view.currency, locale);
      body = (
        <>
          <ReportPeriod from={view.from} to={view.to} currency={view.currency} />
          {notices}
          <div className="grid min-w-0 grid-cols-1 items-start gap-4 desk:grid-cols-2">
            <Panel title={t('categories.distribution')} headingAs="h3">
              <DonutChart
                size="lg"
                label={t('categories.chartName')}
                segments={ringShares(view.rows, t('categories.other')).map((part) => ({
                  key: part.key,
                  label: part.label,
                  basisPoints: part.basisPoints,
                }))}
                formatPercent={(share) => formatRingPercent(share, locale)}
                centre={<DonutCentre label={t('categories.centre')} value={total} />}
              />
            </Panel>
            <Panel title={t('categories.detail')} headingAs="h3">
              <ul aria-label={t('categories.listName')} className="divide-y divide-border/70">
                {view.rows.map((row) => (
                  <li
                    key={row.key}
                    className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-small"
                  >
                    <CategoryVisual
                      icon={row.icon ?? ''}
                      color={row.color ?? ''}
                      name={row.label}
                      className="size-9"
                    />
                    <span className="min-w-0 flex-1 basis-20 wrap-anywhere">{row.label}</span>
                    <span className="ml-auto flex flex-wrap items-center justify-end gap-x-3 tabular-nums">
                      <span>{formatMoney(row.amount, view.currency, locale)}</span>
                      <span className="w-10 shrink-0 text-right text-muted-foreground">
                        {row.underOne
                          ? t('categories.underOne')
                          : t('categories.percent', { percent: row.percent })}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
          <ReportFootnote cardPurchases />
        </>
      );
      break;
    }
  }

  return (
    <section aria-label={t('categories.title')} className="grid grid-cols-1 gap-4">
      <h2 className="sr-only">{t('categories.title')}</h2>
      {filters}
      {body}
    </section>
  );
}
