'use client';

import { Button } from '@/components/ui/button';
import { ColumnChart } from '@/components/ui/column-chart';
import { Panel } from '@/components/ui/panel';
import { formatCompact } from '@/lib/chart-scale';
import { plainDecimal } from '@/lib/plain-decimal';
import { downloadFile } from '@/lib/download-file';
import { csv } from '@/features/data-export/table';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/routing';
import { cn } from '@/lib/utils';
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
import type { IncomeExpensesView } from '../report-view';
import type { ReportState } from '../use-report';
import { IncomeExpensesSkeleton } from './income-expenses-skeleton';
import { signedMoney } from './signed-money';
import { HeroCard } from '@/components/ui/hero-card';
import { useAmountsHidden, useMoneyFormatter } from '@/lib/hidden-amounts';

/** Most months the drawing and the list carry (the answer is bounded by the 12-month limit). */
const MAX_DRAWN_MONTHS = 24;

export interface IncomeExpensesScreenProps {
  locale: Locale;
  /** The filter bar, supplied by the container. */
  filters: ReactNode;
  state: ReportState<IncomeExpensesView>;
  /** An account or tag filter is active. */
  filtered: boolean;
  onRetry: () => void;
  onWiden: () => void;
  onClearFilters: () => void;
}

/** Presentational: every state of the report, drawn from what it is given. */
export function IncomeExpensesScreen({
  locale,
  filters,
  state,
  filtered,
  onRetry,
  onWiden,
  onClearFilters,
}: IncomeExpensesScreenProps) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('reports');
  const labels = useTranslations('fynix');
  const format = useFormatter();
  const day = (value: string) =>
    format.dateTime(new Date(`${value}T00:00:00Z`), { dateStyle: 'medium', timeZone: 'UTC' });

  const hidden = useAmountsHidden();
  const monthName = (month: string) =>
    format.dateTime(new Date(`${month}-01T00:00:00Z`), {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });

  function body() {
    switch (state.status) {
      case 'loading':
        return (
          <ReportLoading>
            <IncomeExpensesSkeleton />
          </ReportLoading>
        );
      case 'failed':
        return <ReportError retrying={state.retrying} onRetry={onRetry} />;
      case 'offline':
        return <ReportOffline onRetry={onRetry} />;
      case 'filterGone':
        return <FilterGoneAlert onReload={onClearFilters} />;
      case 'badRange':
        // A range refused locally is already explained next to the date fields.
        return state.reason === 'server' ? <RangeAlert /> : null;
      case 'ready': {
        const view = state.data;
        const months = view.months.slice(0, MAX_DRAWN_MONTHS);
        const notices = (
          <ReportNotices
            unconvertedShares={view.unconvertedShareCount}
            unconvertedInstallments={view.unconvertedInstallmentCount}
            unconvertedRefunds={view.unconvertedRefundCount}
            filtered={filtered}
          />
        );
        const active = months.filter((month) => month.income !== 0n || month.expenses !== 0n);
        if (active.length === 0) {
          return (
            <>
              {notices}
              <ReportEmpty from={view.from} to={view.to} onWiden={onWiden} />
              <ReportFootnote cardPurchases />
            </>
          );
        }
        const income = months.reduce((sum, month) => sum + month.income, 0n);
        const expenses = months.reduce((sum, month) => sum + month.expenses, 0n);
        const net = income - expenses;
        const quiet = months.length - active.length;
        return (
          <>
            <ReportPeriod from={view.from} to={view.to} currency={view.currency} />
            {notices}
            <HeroCard
              label={t('incomeExpenses.title')}
              title={t('incomeExpenses.net')}
              figures={[signedMoney(net, view.currency, locale, formatMoney)]}
              rows={[
                {
                  label: t('incomeExpenses.income'),
                  values: [formatMoney(income, view.currency, locale)],
                },
                {
                  label: t('incomeExpenses.expenses'),
                  values: [formatMoney(expenses, view.currency, locale)],
                },
                {
                  label: t('incomeExpenses.savings'),
                  values: [
                    income > 0n
                      ? t('incomeExpenses.savingsPercent', {
                          percent: format.number((net * 100n) / income),
                        })
                      : t('incomeExpenses.savingsNone'),
                  ],
                },
              ]}
            />
            <Panel
              title={t('incomeExpenses.chartTitle')}
              headingAs="h3"
              actions={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    downloadFile(
                      csv([
                        ['month', 'currency', 'income', 'expenses', 'net'],
                        ...months.map((month) => [
                          month.month,
                          view.currency,
                          plainDecimal(month.income),
                          plainDecimal(month.expenses),
                          plainDecimal(month.net),
                        ]),
                      ]),
                      `pesly-${view.from}-${view.to}.csv`,
                      'text/csv;charset=utf-8',
                    );
                  }}
                >
                  {labels('exportCsv')}
                </Button>
              }
            >
              <p className="sr-only">
                {t('incomeExpenses.chartSummary', {
                  from: day(view.from),
                  to: day(view.to),
                  months: months.length,
                })}
              </p>
              <ColumnChart
                label={t('incomeExpenses.chartName')}
                legend={{ up: t('incomeExpenses.income'), down: t('incomeExpenses.expenses') }}
                formatTick={(value) => (hidden ? '' : formatCompact(value, locale))}
                columns={months.map((month) => ({
                  key: month.month,
                  label: format.dateTime(new Date(`${month.month}-01T00:00:00Z`), {
                    month: 'short',
                    timeZone: 'UTC',
                  }),
                  up: month.income,
                  down: month.expenses,
                  description: t('incomeExpenses.column', {
                    month: monthName(month.month),
                    income: formatMoney(month.income, view.currency, locale),
                    expenses: formatMoney(month.expenses, view.currency, locale),
                  }),
                }))}
              />
            </Panel>
            <Panel title={t('incomeExpenses.listName')} headingAs="h3">
              <ul
                aria-label={t('incomeExpenses.listName')}
                className="grid divide-y divide-border/70"
              >
                {[...active].reverse().map((month) => (
                  <li key={month.month} className="grid gap-0.5 py-3">
                    <span className="flex items-baseline justify-between gap-3 wrap-anywhere">
                      <span className="text-small first-letter:uppercase">
                        {monthName(month.month)}
                      </span>
                      <span
                        className={cn(
                          'text-small font-medium tabular-nums',
                          month.net > 0n && 'text-income',
                          month.net < 0n && 'text-expense',
                        )}
                      >
                        {signedMoney(month.net, view.currency, locale, formatMoney)}
                      </span>
                    </span>
                    <span className="text-caption text-muted-foreground tabular-nums">
                      {t('incomeExpenses.income')}{' '}
                      {formatMoney(month.income, view.currency, locale)} ·{' '}
                      {t('incomeExpenses.expenses')}{' '}
                      {formatMoney(month.expenses, view.currency, locale)}
                    </span>
                  </li>
                ))}
              </ul>
              {quiet > 0 ? (
                <p className="text-caption text-muted-foreground">
                  {t('incomeExpenses.quietMonths', { count: quiet })}
                </p>
              ) : null}
            </Panel>
            <ReportFootnote cardPurchases />
          </>
        );
      }
    }
  }

  return (
    <div className="grid min-w-0 gap-4">
      <h2 className="sr-only">{t('incomeExpenses.title')}</h2>
      {filters}
      {body()}
    </div>
  );
}
