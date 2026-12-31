'use client';
import { useFormatter, useTranslations } from 'next-intl';
import { ColumnChart } from '@/components/ui/column-chart';
import type { IncomeExpensesView } from '@/features/reports/report-view';
import type { Locale } from '@/i18n/routing';
import { formatCompact } from '@/lib/chart-scale';
import { useAmountsHidden, useMoneyFormatter } from '@/lib/hidden-amounts';

/** Income over the line and expenses under it, month by month. */
export function CashFlow({
  view,
  locale,
  label,
}: {
  view: IncomeExpensesView;
  locale: Locale;
  label: string;
}) {
  const t = useTranslations('reports.incomeExpenses');
  const format = useFormatter();
  const money = useMoneyFormatter();
  const hidden = useAmountsHidden();
  return (
    <ColumnChart
      label={label}
      legend={{ up: t('income'), down: t('expenses') }}
      formatTick={(value) => (hidden ? '' : formatCompact(value, locale))}
      columns={view.months.map((month) => {
        const date = new Date(month.month + '-01T00:00:00Z');
        return {
          key: month.month,
          label: format.dateTime(date, { month: 'short', timeZone: 'UTC' }),
          up: month.income,
          down: month.expenses,
          description: t('monthDescription', {
            month: format.dateTime(date, { month: 'long', year: 'numeric', timeZone: 'UTC' }),
            income: money(month.income, view.currency, locale),
            expenses: money(month.expenses, view.currency, locale),
          }),
        };
      })}
    />
  );
}
