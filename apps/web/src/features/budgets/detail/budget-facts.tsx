'use client';

import { todayInTimeZone } from '@pesly/shared';
import { CalendarDays, ChartPie, Gauge, Target, Wallet } from 'lucide-react';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { Panel } from '@/components/ui/panel';
import { FactList } from '@/components/ui/stat-tile';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { daysOfBudgetMonth } from '../helpers/budget-month';
import { budgetStanding, type BudgetView } from '../helpers/budget-view';

/** The month of the budget in facts, and in one sentence how it is going. */
export function BudgetFacts({ view }: { view: BudgetView }) {
  const t = useTranslations('budgets.detail.facts');
  const locale = useLocale();
  const formatMoney = useMoneyFormatter();
  const money = (amount: bigint) => formatMoney(amount, view.currency, locale);
  const days = daysOfBudgetMonth(view.month);
  // The month in course is averaged over the days that have passed, not over the whole month.
  const today = todayInTimeZone(new Date(), useTimeZone() ?? 'UTC');
  const elapsed = today.startsWith(view.month) ? Number.parseInt(today.slice(-2), 10) : days;
  const standing = budgetStanding(view);
  return (
    <>
      <Panel title={t('title')}>
        <FactList
          facts={[
            { icon: <Wallet />, label: t('spent'), value: money(view.spent) },
            { icon: <Target />, label: t('available'), value: money(view.available) },
            {
              icon: <ChartPie />,
              label: t('used'),
              // Only rescales 0-100 to the fraction the locale percent formatter expects.
              value: t('percent', { percent: view.percentage / 100 }),
            },
            { icon: <CalendarDays />, label: t('days'), value: String(days) },
            { icon: <Gauge />, label: t('average'), value: money(view.spent / BigInt(elapsed)) },
          ]}
        />
      </Panel>
      <section
        aria-label={t(`standing.${standing}.title`)}
        className="grid gap-1 rounded-card bg-accent p-4 text-accent-foreground md:p-5"
      >
        <h2 className="text-heading">{t(`standing.${standing}.title`)}</h2>
        <p className="text-small">
          {t(`standing.${standing}.text`, {
            amount: money(view.remaining < 0n ? -view.remaining : view.remaining),
          })}
        </p>
      </section>
    </>
  );
}
