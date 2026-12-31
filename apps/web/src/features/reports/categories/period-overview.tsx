'use client';
import { addDays } from '@pesly/shared';
import { useTranslations, useLocale } from 'next-intl';
import { useCallback } from 'react';
import { ArrowDownLeft, ArrowUpRight, Scale, TrendingUp } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { StatTile, StatTiles } from '@/components/ui/stat-tile';
import { plainDecimal } from '@/lib/plain-decimal';
import { signedPercent } from '@/lib/signed-percent';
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
    <Panel title={t('fynix.overview')}>
      <Remote load={load}>
        {({ income, expenses, previous, currency }) => (
          <StatTiles className="lg:grid-cols-4">
            <StatTile
              className="border border-border/70"
              icon={<ArrowDownLeft />}
              label={t('reports.incomeExpenses.income')}
              values={[money(income, currency, locale)]}
            />
            <StatTile
              className="border border-border/70"
              icon={<ArrowUpRight />}
              label={t('reports.incomeExpenses.expenses')}
              values={[money(expenses, currency, locale)]}
            />
            <StatTile
              className="border border-border/70"
              icon={<Scale />}
              label={t('reports.incomeExpenses.net')}
              values={[money(income - expenses, currency, locale)]}
            />
            {previous !== null && previous > 0n ? (
              <StatTile
                highlighted
                icon={<TrendingUp />}
                label={t('fynix.versus')}
                values={[signedPercent(expenses - previous, previous)]}
              />
            ) : null}
          </StatTiles>
        )}
      </Remote>
      <div className="flex flex-wrap gap-3">
        <Link
          className={buttonVariants({ className: 'max-w-full whitespace-normal' })}
          href={
            '/reports/income-expenses?' +
            serializeReportFilters({ ...filters, from, to }).toString()
          }
        >
          {t('fynix.report')}
        </Link>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            downloadFile(
              csv([
                ['from', 'to', 'category', 'currency', 'amount'],
                ...view.rows.map((row) => [
                  from,
                  to,
                  row.label,
                  view.currency,
                  plainDecimal(row.amount),
                ]),
              ]),
              'pesly-' + from + '-' + to + '.csv',
              'text/csv;charset=utf-8',
            );
          }}
        >
          {t('fynix.exportCsv')}
        </Button>
      </div>
    </Panel>
  );
}
