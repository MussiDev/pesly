'use client';

import { CalendarDays, CalendarSync, ChartPie, PiggyBank, Target } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Panel } from '@/components/ui/panel';
import { FactList } from '@/components/ui/stat-tile';
import { formatCalendarDate } from '@/features/credit-cards/format-dates';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import type { GoalView } from '../helpers/goal-view';

/** The goal in facts: how much, how far, until when and what comes next. */
export function GoalFacts({ goal }: { goal: GoalView }) {
  const t = useTranslations('goals.detail.facts');
  const tCard = useTranslations('goals.card');
  const locale = useLocale();
  const formatMoney = useMoneyFormatter();
  const money = (amount: bigint) => formatMoney(amount, goal.currency, locale);
  const left = goal.targetAmount - goal.progress;
  return (
    <Panel title={t('title')}>
      <FactList
        facts={[
          { icon: <Target />, label: t('target'), value: money(goal.targetAmount) },
          { icon: <PiggyBank />, label: t('saved'), value: money(goal.progress) },
          { icon: <ChartPie />, label: t('left'), value: money(left > 0n ? left : 0n) },
          {
            icon: <CalendarDays />,
            label: t('targetDate'),
            value:
              goal.targetDate === null ? t('none') : formatCalendarDate(goal.targetDate, locale),
          },
          {
            icon: <CalendarSync />,
            label: t('plan'),
            value:
              goal.plan === null
                ? t('none')
                : tCard('plan', { amount: money(goal.plan.amount), day: goal.plan.day }),
          },
          ...(goal.plan?.next == null
            ? []
            : [
                {
                  icon: <CalendarDays />,
                  label: t('next'),
                  value: formatCalendarDate(goal.plan.next, locale),
                },
              ]),
        ]}
      />
    </Panel>
  );
}
