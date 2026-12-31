'use client';
import { addDays } from '@pesly/shared';
import { useTranslations, useLocale } from 'next-intl';
import { useCallback } from 'react';
import { Remote } from '@/components/ui/remote';
import { Link } from '@/i18n/navigation';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { useApiClient } from '@/lib/api-client-provider';
import { downloadFile } from '@/lib/download-file';
import { csv } from '@/features/data-export/table';
import { serializeReportFilters, type ReportFilterValues } from '../report-filters-state';
import type { CategoriesView } from '../report-view';

export function PeriodOverview({
  view,
  filters,
}: {
  view: CategoriesView;
  filters: ReportFilterValues;
}) {
  const api = useApiClient();
  const money = useMoneyFormatter();
  const locale = useLocale();
  const t = useTranslations();
  const { from, to } = view;
  const load = useCallback(async () => {
    const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
    const [now, before] = await Promise.all([
      api.getIncomeExpenses({ ...filters, from, to }),
      api.getIncomeExpenses({ ...filters, from: addDays(from, -days), to: addDays(from, -1) }),
    ]);
    if (!now.ok) return null;
    const income = now.data.months.reduce((n, m) => n + BigInt(m.income), 0n);
    const expenses = now.data.months.reduce((n, m) => n + BigInt(m.expenses), 0n);
    const previous =
      before.ok && before.data.currency === now.data.currency
        ? before.data.months.reduce((n, m) => n + BigInt(m.expenses), 0n)
        : null;
    return { income, expenses, previous, currency: now.data.currency };
  }, [api, filters, from, to]);
  return (
    <section className="grid gap-3 rounded-card bg-card p-4">
      <h2 className="text-heading">{t('fynix.overview')}</h2>
      <Remote load={load}>
        {({ income, expenses, previous, currency }) => (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ['income', income],
                ['expenses', expenses],
                ['net', income - expenses],
              ] as const
            ).map(([key, value]) => (
              <div key={key} className="grid gap-2 rounded-lg border p-3 text-small">
                {t('reports.incomeExpenses.' + key)}
                <span className="text-heading wrap-anywhere">{money(value, currency, locale)}</span>
              </div>
            ))}
            {previous && previous > 0n ? (
              <div className="grid gap-2 rounded-lg bg-accent p-3 text-small">
                {t('fynix.versus')}
                <span className="text-heading">
                  {String(((expenses - previous) * 100n) / previous)}%
                </span>
              </div>
            ) : null}
          </div>
        )}
      </Remote>
      <div className="flex flex-wrap gap-3">
        <Link
          className="min-h-11 rounded-lg bg-primary px-4 py-3 text-small text-primary-foreground"
          href={
            '/reports/income-expenses?' +
            serializeReportFilters({ ...filters, from, to }).toString()
          }
        >
          {t('fynix.report')}
        </Link>
        <button
          className="min-h-11 rounded-lg border px-4 text-small"
          onClick={() => {
            downloadFile(
              csv([
                ['from', 'to', 'category', 'currency', 'amountMinor'],
                ...view.rows.map((row) => [from, to, row.label, view.currency, String(row.amount)]),
              ]),
              'pesly-' + from + '-' + to + '.csv',
              'text/csv;charset=utf-8',
            );
          }}
        >
          {t('fynix.exportCsv')}
        </button>
      </div>
    </section>
  );
}
