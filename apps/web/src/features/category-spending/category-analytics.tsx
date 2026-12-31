'use client';
import { todayInTimeZone } from '@pesly/shared';
import { useFormatter, useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { Remote } from '@/components/ui/remote';
import { DistributionRing } from '@/components/ui/distribution-ring';
import { Link } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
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
  return (
    <section className="grid gap-4 rounded-card bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-heading">{t('fynix.categories')}</h2>
        <input
          className="min-h-11 rounded-lg border bg-card px-3"
          aria-label={t('fynix.categories')}
          type="month"
          max={today.slice(0, 7)}
          value={month}
          onChange={(event) => {
            if (event.target.validity.valid && event.target.value) setMonth(event.target.value);
          }}
        />
      </div>
      <Remote load={load}>
        {(data) => {
          const view = toCategoriesView(data, locale, {
            groupShares: t('reports.categories.groupShares'),
            unnamed: t('reports.categories.unnamed'),
          });
          return view.rows.length === 0 ? (
            <p>{t('fynix.empty')}</p>
          ) : (
            <>
              <div className="grid items-center gap-4 lg:grid-cols-[1fr_2fr]">
                <div className="fynix-wave flex items-center justify-around gap-3 p-4">
                  <div className="grid min-w-0 flex-1 gap-2">
                    <span>{t('dashboard.spending.title')}</span>
                    <span className="text-title wrap-anywhere">
                      {money(view.total, view.currency, locale)}
                    </span>
                  </div>
                  <div className="w-1/3">
                    <DistributionRing amounts={view.rows.map((row) => row.amount)} />
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {view.rows.map((row, i) => {
                    const usable = data.categories.some((c) => c.categoryId === row.key);
                    const body = (
                      <span className="grid gap-1 rounded-lg border p-3 text-small">
                        <span className="flex items-center gap-2">
                          <span
                            className="size-3 rounded-sm"
                            style={{ background: 'var(--chart-' + String((i % 5) + 1) + ')' }}
                          />
                          {row.label}
                        </span>
                        <span className="wrap-anywhere">
                          {money(row.amount, view.currency, locale)} ·{' '}
                          {row.underOne ? '<1' : row.percent}%
                        </span>
                      </span>
                    );
                    return usable ? (
                      <Link
                        key={row.key}
                        href={'/categories/spending?id=' + row.key + '&month=' + month}
                      >
                        {body}
                      </Link>
                    ) : (
                      <div key={row.key}>{body}</div>
                    );
                  })}
                </div>
              </div>
              {view.unconvertedRefundCount +
                view.unconvertedShareCount +
                view.unconvertedInstallmentCount >
              0 ? (
                <p role="note">{t('fynix.partial')}</p>
              ) : null}
            </>
          );
        }}
      </Remote>
    </section>
  );
}

export function CategoryTrend({ id, month }: { id: string; month: string }) {
  const [count, setCount] = useState(6);
  const api = useApiClient();
  const t = useTranslations('fynix');
  const money = useMoneyFormatter();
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
    <section className="grid gap-4 rounded-card bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-heading">{t('trend')}</h2>
        <select
          value={count}
          className="min-h-11 rounded-lg border bg-card px-3"
          aria-label={t('trend')}
          onChange={(e) => {
            setCount(Number(e.target.value));
          }}
        >
          {[3, 6, 12].map((n) => (
            <option key={n} value={n}>
              {t('months', { count: n })}
            </option>
          ))}
        </select>
      </div>
      <Remote load={load}>
        {(series) => {
          const max = series.reduce((a, m) => (m.amount > a ? m.amount : a), 1n);
          const current = series.at(-1);
          const previous = series.at(-2);
          return (
            <>
              <ul className="flex gap-3 overflow-x-auto pb-2">
                {series.map((row) => (
                  <li
                    className="grid min-w-20 flex-1 gap-1 text-center text-caption"
                    key={row.period}
                  >
                    <span>{money(row.amount, row.currency, locale)}</span>
                    <span className="flex h-26 items-end justify-center">
                      <span
                        className="w-2/3 rounded-t-md bg-chart-2"
                        style={{
                          height: String(row.amount > 0n ? (row.amount * 100n) / max : 0n) + '%',
                        }}
                      />
                    </span>
                    {format.dateTime(new Date(row.period + '-01T12:00:00Z'), {
                      month: 'short',
                      timeZone: 'UTC',
                    })}
                  </li>
                ))}
              </ul>
              {current && current.total > 0n ? (
                <p>
                  {t('pct')} · {String((current.amount * 100n) / current.total)}%
                </p>
              ) : null}
              {current &&
              previous &&
              previous.amount > 0n &&
              previous.currency === current.currency ? (
                <p>
                  {t('compare')} ·{' '}
                  {String(((current.amount - previous.amount) * 100n) / previous.amount)}%
                </p>
              ) : null}
            </>
          );
        }}
      </Remote>
    </section>
  );
}
