'use client';

import { CalendarDays, Target } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { IconTile } from '@/components/ui/icon-tile';
import { ProgressRing } from '@/components/ui/progress-ring';
import { formatCalendarDate } from '@/features/credit-cards/format-dates';
import { Link } from '@/i18n/navigation';
import type { GoalView } from '../helpers/goal-view';
import { GoalProgress } from './goal-progress';

/** One goal; the whole card opens its detail. */
export function GoalCard({ goal }: { goal: GoalView }) {
  const t = useTranslations('goals.card');
  const locale = useLocale();
  return (
    <li aria-label={goal.name}>
      <Link
        href={`/goals/${goal.id}`}
        className="grid h-full min-h-11 content-start gap-4 rounded-card bg-card p-4 transition-colors outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:p-5"
      >
        <span className="flex items-center gap-3">
          <IconTile>
            <Target />
          </IconTile>
          <span className="min-w-0 text-body font-medium wrap-anywhere">{goal.name}</span>
        </span>
        <div className="grid grid-cols-[32%_minmax(0,1fr)] items-center gap-4">
          <ProgressRing percent={goal.barWidth}>
            <span>
              {goal.percentage}
              <span>%</span>
            </span>
          </ProgressRing>
          <GoalProgress goal={goal} />
        </div>
        {goal.targetDate === null ? null : (
          <span className="flex items-center gap-2 text-small text-muted-foreground">
            <CalendarDays aria-hidden="true" className="size-4.5" />
            {t('targetDate', { date: formatCalendarDate(goal.targetDate, locale) })}
          </span>
        )}
      </Link>
    </li>
  );
}
