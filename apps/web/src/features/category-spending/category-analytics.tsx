'use client';
import { todayInTimeZone } from '@pesly/shared';
import { useFormatter, useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { Remote } from '@/components/ui/remote';
import { ColumnChart } from '@/components/ui/column-chart';
import { DonutCentre, DonutChart } from '@/components/ui/donut-chart';
import { HeroCard } from '@/components/ui/hero-card';
import { Input } from '@/components/ui/input';
import { CategoryVisual } from '@/features/categories/components/category-visual';
import type { CategoryRowView } from '@/features/reports/report-view';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { Panel } from '@/components/ui/panel';
import { Select } from '@/components/ui/select';
import { StatTile, StatTiles } from '@/components/ui/stat-tile';
import { formatCompact } from '@/lib/chart-scale';
import { signedPercent } from '@/lib/signed-percent';
import { formatRingPercent, ringShares } from '@/lib/ring-shares';
import { useApiClient } from '@/lib/api-client-provider';
import { useAmountsHidden, useMoneyFormatter } from '@/lib/hidden-amounts';
import { toCategoriesView } from '../reports/report-adapters';
import { addMonth, monthRange } from './category-spending-month';

export function CategoryOverview() {
  const api = useApiClient();
  const zone = useTimeZone() ?? 'UTC';
  const today = todayInTimeZone(new Date(), zone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const locale = useLocale() === 'en' ? 'en' : 'es';
  const t = useTranslations();
  const money = useMoneyFormatter();
  const load = useCallback(async () => {
    const range = monthRange(month);
    const result = await api.getExpensesByCategory({
      ...range,
      to: range.to > today ? today : range.to,
    });
    return result.ok ? result.data : null;
  }, [api, month, today]);
  const picker = (
    <Input
      className="w-auto text-foreground"
      aria-label={t('fynix.month')}
      type="month"
      max={today.slice(0, 7)}
      value={month}
      onChange={(event) => {
        if (event.target.validity.valid && event.target.value) setMonth(event.target.value);
      }}
    />
  );
  return (
    <Remote load={load}>
      {(data) => {
        const view = toCategoriesView(data, locale, {
          groupShares: t('reports.categories.groupShares'),
          unnamed: t('reports.categories.unnamed'),
        });
        const total = money(view.total, view.currency, locale);
        const parts = ringShares(
          view.rows.map((row) => ({
            key: row.key,
            label: row.label,
            amount: row.amount,
            href: data.categories.some((c) => c.categoryId === row.key)
              ? `/categories/spending?id=${row.key}&month=${month}`
              : undefined,
          })),
          t('fynix.other'),
        );
        const partial =
          view.unconvertedRefundCount +
            view.unconvertedShareCount +
            view.unconvertedInstallmentCount >
          0;
        return (
          <div className="grid min-w-0 gap-4">
            <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
              <HeroCard
                label={t('fynix.categories')}
                title={t('fynix.monthSpending')}
                figures={[total]}
              >
                <div>{picker}</div>
                {partial ? (
                  <p role="note" className="text-caption">
                    {t('fynix.partial')}
                  </p>
                ) : null}
              </HeroCard>
              <Panel title={t('fynix.categories')}>
                {parts.length === 0 ? (
                  <p className="text-small text-muted-foreground">{t('fynix.empty')}</p>
                ) : (
                  <DonutChart
                    size="lg"
                    label={t('fynix.categories')}
                    segments={parts.map((part) => ({
                      ...part,
                      amount: money(part.amount, view.currency, locale),
                    }))}
                    formatPercent={(share) => formatRingPercent(share, locale)}
                    centre={<DonutCentre label={t('fynix.total')} value={total} />}
                  />
                )}
              </Panel>
            </div>
            {view.rows.length === 0 ? null : (
              <CategoryTiles rows={view.rows} currency={view.currency} month={month} />
            )}
          </div>
        );
      }}
    </Remote>
  );
}

/** One tile per category with spending in the month: its icon, its amount and its share. */
function CategoryTiles({
  rows,
  currency,
  month,
}: {
  rows: readonly CategoryRowView[];
  currency: 'ARS' | 'USD';
  month: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const money = useMoneyFormatter();
  return (
    <Panel title={t('fynix.categoriesOfMonth')}>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((row) => {
          const content = (
            <>
              <CategoryVisual icon={row.icon ?? ''} color={row.color ?? ''} name={row.label} />
              <span className="grid min-w-0 gap-0.5">
                <span className="text-small wrap-anywhere">{row.label}</span>
                <span className="text-small font-medium tabular-nums">
                  {money(row.amount, currency, locale)}
                </span>
                <span className="text-caption text-muted-foreground tabular-nums">
                  {row.underOne
                    ? t('reports.categories.underOne')
                    : t('reports.categories.percent', { percent: row.percent })}
                </span>
              </span>
            </>
          );
          const tile = 'flex min-w-0 items-center gap-3 rounded-lg border border-border/70 p-3';
          return (
            <li key={row.key}>
              {row.categoryId == null ? (
                <div className={tile}>{content}</div>
              ) : (
                <Link
                  href={`/categories/spending?id=${row.categoryId}&month=${month}`}
                  className={cn(
                    tile,
                    'outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring',
                  )}
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export function CategoryTrend({ id, month }: { id: string; month: string }) {
  const [count, setCount] = useState(6);
  const api = useApiClient();
  const t = useTranslations('fynix');
  const money = useMoneyFormatter();
  const hidden = useAmountsHidden();
  const locale = useLocale();
  const format = useFormatter();
  const today = todayInTimeZone(new Date(), useTimeZone() ?? 'UTC');
  const load = useCallback(async () => {
    const series = [];
    for (let index = 0; index < count; index++) {
      const period = addMonth(month, -index);
      const range = monthRange(period);
      const response = await api.getExpensesByCategory({
        ...range,
        to: range.to > today ? today : range.to,
      });
      if (!response.ok) return null;
      const item = response.data.categories.find((c) => c.categoryId === id);
      const { currency, total } = response.data;
      series.unshift({
        period,
        amount: BigInt(item?.amount ?? '0'),
        currency,
        total: BigInt(total),
      });
    }
    return series;
  }, [id, month, count, api, today]);
  return (
    <Panel
      title={t('trend')}
      actions={
        <Select
          value={count}
          className="w-auto"
          aria-label={t('trend')}
          onChange={(event) => {
            setCount(Number(event.target.value));
          }}
        >
          {[3, 6, 12].map((n) => (
            <option key={n} value={n}>
              {t('months', { count: n })}
            </option>
          ))}
        </Select>
      }
    >
      <Remote load={load}>
        {(series) => {
          const current = series.at(-1);
          const previous = series.at(-2);
          const comparable =
            current !== undefined &&
            previous !== undefined &&
            previous.amount > 0n &&
            previous.currency === current.currency;
          return (
            <div className="grid gap-4">
              <ColumnChart
                label={t('trend')}
                formatTick={(value) => (hidden ? '' : formatCompact(value, locale))}
                columns={series.map((row) => {
                  const date = new Date(row.period + '-01T12:00:00Z');
                  return {
                    key: row.period,
                    label: format.dateTime(date, { month: 'short', timeZone: 'UTC' }),
                    up: row.amount,
                    highlighted: row.period === month,
                    description: `${format.dateTime(date, { month: 'long', year: 'numeric', timeZone: 'UTC' })}: ${money(row.amount, row.currency, locale)}`,
                  };
                })}
              />
              <StatTiles>
                {current && current.total > 0n ? (
                  <StatTile
                    highlighted
                    label={t('pct')}
                    values={[
                      `${String((current.amount * 200n + current.total) / (current.total * 2n))}%`,
                    ]}
                  />
                ) : null}
                {comparable ? (
                  <StatTile
                    highlighted
                    label={t('compare')}
                    values={[signedPercent(current.amount - previous.amount, previous.amount)]}
                  />
                ) : null}
              </StatTiles>
            </div>
          );
        }}
      </Remote>
    </Panel>
  );
}
