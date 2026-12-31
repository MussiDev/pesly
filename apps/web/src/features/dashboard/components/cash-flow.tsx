'use client';
import { useFormatter, useTranslations } from 'next-intl';
import type { Locale } from '@/i18n/routing';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import type { IncomeExpensesView } from '@/features/reports/report-view';

export function CashFlow({ view, locale }: { view: IncomeExpensesView; locale: Locale }) {
  const t = useTranslations('reports.incomeExpenses');
  const format = useFormatter();
  const money = useMoneyFormatter();
  const max = view.months.reduce(
    (a, m) => [m.income, m.expenses, -m.expenses].reduce((p, v) => (v > p ? v : p), a),
    1n,
  );
  const height = (v: bigint) => String(((v < 0n ? -v : v) * 100n) / max) + '%';
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex justify-end gap-4 text-caption">
        <span>
          <i className="mr-2 inline-block size-3 rounded-xs bg-chart-1" />
          {t('income')}
        </span>
        <span>
          <i className="mr-2 inline-block size-3 rounded-xs bg-chart-2" />
          {t('expenses')}
        </span>
      </div>
      <ul data-months={view.months.length} className="fynix-flow flex min-w-0 justify-around gap-1">
        {view.months.map((m) => {
          const label = format.dateTime(new Date(m.month + '-01T00:00:00Z'), {
            month: 'short',
            timeZone: 'UTC',
          });
          const description = [
            m.month,
            t('income'),
            money(m.income, view.currency, locale),
            t('expenses'),
            money(m.expenses, view.currency, locale),
          ].join(' ');
          return (
            <li
              className="flex min-w-0 flex-1 flex-col items-center"
              key={m.month}
              title={description}
            >
              <span className="sr-only">{description}</span>
              <span className="flex h-22 w-full items-end justify-center border-b">
                <span
                  className="w-2/3 rounded-t-sm bg-chart-1"
                  style={{ height: height(m.income) }}
                />
              </span>
              <span className="flex h-22 w-full justify-center">
                <span
                  className="w-2/3 rounded-b-sm bg-chart-2"
                  style={{ height: height(m.expenses) }}
                />
              </span>
              <span aria-hidden className="mt-1 text-caption capitalize">
                {label}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
