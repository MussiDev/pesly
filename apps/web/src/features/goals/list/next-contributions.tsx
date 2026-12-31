'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Panel } from '@/components/ui/panel';
import { formatShortDate } from '@/features/credit-cards/format-dates';
import { Link } from '@/i18n/navigation';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import type { GoalView } from '../helpers/goal-view';

/** The next contribution of every goal with a plan, soonest first. A reminder: nothing is recorded alone. */
export function NextContributions({ goals }: { goals: readonly GoalView[] }) {
  const t = useTranslations('goals.list.next');
  const locale = useLocale();
  const formatMoney = useMoneyFormatter();
  const planned = goals
    .flatMap((goal) =>
      goal.plan === null || goal.plan.next === null
        ? []
        : [{ goal, amount: goal.plan.amount, next: goal.plan.next }],
    )
    .sort((a, b) => (a.next === b.next ? 0 : a.next < b.next ? -1 : 1));
  return (
    <Panel title={t('title')} description={t('description')}>
      {planned.length === 0 ? (
        <p className="text-small text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="divide-y divide-border/70">
          {planned.map(({ goal, amount, next }) => (
            <li key={goal.id}>
              <Link
                href={`/goals/${goal.id}`}
                className="flex min-h-11 items-center gap-3 rounded-lg py-2 text-small outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1 truncate">{goal.name}</span>
                <span className="shrink-0 text-muted-foreground">
                  {formatShortDate(next, locale)}
                </span>
                <span className="shrink-0 font-medium tabular-nums">
                  {formatMoney(amount, goal.currency, locale)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
