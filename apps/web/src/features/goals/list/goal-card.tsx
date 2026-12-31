'use client';

import { DistributionRing } from '@/components/ui/distribution-ring';
import { Link } from '@/i18n/navigation';
import type { GoalView } from '../helpers/goal-view';
import { GoalProgress } from './goal-progress';

/** One goal; the whole card opens its detail. */
export function GoalCard({ goal }: { goal: GoalView }) {
  return (
    <li aria-label={goal.name}>
      <Link
        href={`/goals/${goal.id}`}
        className="grid min-h-11 gap-3 rounded-card bg-card p-4 focus-visible:outline-2"
      >
        <span className="text-body font-medium">{goal.name}</span>
        <div className="grid grid-cols-[32%_minmax(0,1fr)] items-center gap-4">
          <DistributionRing amounts={[BigInt(goal.barWidth), BigInt(100 - goal.barWidth)]}>
            <span>
              {goal.percentage}
              <span>%</span>
            </span>
          </DistributionRing>
          <GoalProgress goal={goal} />
        </div>
      </Link>
    </li>
  );
}
