'use client';

import type { IncomeExpensesResponse } from '@pesly/shared';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { ColumnChart } from '@/components/ui/column-chart';
import { formatCompact } from '@/lib/chart-scale';
import { useAmountsHidden, useMoneyFormatter } from '@/lib/hidden-amounts';

/** Income over expenses, month by month, for the part of the period the report can draw. */
export function ExportPreview({
  report,
  clamped,
}: {
  report: IncomeExpensesResponse;
  clamped: boolean;
}) {
  const t = useTranslations('dataExport.preview');
  const tReport = useTranslations('reports.incomeExpenses');
  const format = useFormatter();
  const locale = useLocale();
  const hidden = useAmountsHidden();
  const money = useMoneyFormatter();
  const months = report.months.map((month) => ({
    month: month.month,
    income: BigInt(month.income),
    expenses: BigInt(month.expenses),
  }));
  if (months.every((month) => month.income === 0n && month.expenses === 0n)) {
    return <p className="text-small text-muted-foreground">{t('empty')}</p>;
  }
  const name = (month: string, style: 'short' | 'long') =>
    format.dateTime(new Date(`${month}-01T00:00:00Z`), {
      month: style,
      ...(style === 'long' ? { year: 'numeric' as const } : {}),
      timeZone: 'UTC',
    });
  return (
    <div className="grid gap-3">
      <p className="text-small text-muted-foreground">
        {t('description', { currency: report.currency })}
      </p>
      <ColumnChart
        label={t('title')}
        legend={{ up: tReport('income'), down: tReport('expenses') }}
        formatTick={(value) => (hidden ? '' : formatCompact(value, locale))}
        columns={months.map(({ month, income, expenses }) => ({
          key: month,
          label: name(month, 'short'),
          up: income,
          down: expenses,
          description: tReport('column', {
            month: name(month, 'long'),
            income: money(income, report.currency, locale),
            expenses: money(expenses, report.currency, locale),
          }),
        }))}
      />
      {clamped ? (
        <p className="text-caption text-muted-foreground">
          {t('clamped', { count: months.length })}
        </p>
      ) : null}
    </div>
  );
}
