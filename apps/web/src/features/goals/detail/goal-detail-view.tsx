'use client';

import type { GoalEntryResponse, GoalResponse, RecordGoalEntryResponse } from '@pesly/shared';
import { Target } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import { Link } from '@/i18n/navigation';
import { GoalDeleteAction } from '../delete/goal-delete-action';
import { GoalEntryActions } from '../entries/goal-entry-actions';
import { toGoalView } from '../helpers/goal-view';
import { GoalProgress } from '../list/goal-progress';
import { GoalFacts } from './goal-facts';
import { GoalEntriesList } from './goal-entries-list';

interface GoalDetailViewProps {
  goal: GoalResponse;
  /** Null for a goal linked to an account: it has no history. */
  entries: ReadonlyArray<GoalEntryResponse> | null;
  hasMore: boolean;
  loadingMore: boolean;
  moreError: ErrorMessageKey | null;
  onLoadMore: () => void;
  onRecorded: (response: RecordGoalEntryResponse) => void;
  onDeleted: () => void;
}

/** One goal: its figures, the entry forms, the history and the edit and delete actions. */
export function GoalDetailView({
  goal,
  entries,
  hasMore,
  loadingMore,
  moreError,
  onLoadMore,
  onRecorded,
  onDeleted,
}: GoalDetailViewProps) {
  const t = useTranslations('goals.detail');
  const view = toGoalView(goal);
  return (
    <div className="grid gap-6">
      <PageHeader
        variant="banner"
        icon={<Target />}
        title={goal.name}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/goals/${encodeURIComponent(goal.id)}/edit`}
              className={buttonVariants({ variant: 'outline' })}
            >
              {t('edit')}
            </Link>
          </div>
        }
      />
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 desk:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 gap-5 desk:order-2">
          <div className="rounded-card bg-card p-4 md:p-5">
            <GoalProgress goal={view} />
          </div>
          <GoalFacts goal={view} />
        </div>
        <div className="grid min-w-0 gap-5">
          <GoalEntryActions goal={goal} onRecorded={onRecorded} />
          {entries === null ? null : (
            <GoalEntriesList
              entries={entries}
              currency={goal.currency}
              hasMore={hasMore}
              loadingMore={loadingMore}
              moreError={moreError}
              onLoadMore={onLoadMore}
            />
          )}
        </div>
      </div>
      <GoalDeleteAction goalId={goal.id} onDeleted={onDeleted} />
    </div>
  );
}
