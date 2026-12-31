'use client';

import { SearchX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { LedgerHead } from '@/components/ui/ledger-row';
import { Panel } from '@/components/ui/panel';
import { ExpenseRow, type ExpenseRowProps } from './expense-row';
import { ExpensesEmptyState } from './expenses-empty-state';

export interface ExpenseListItem extends ExpenseRowProps {
  id: string;
}

/** The total of the selected categories in one currency, already formatted. */
export interface FilteredTotalItem {
  currency: string;
  amount: string;
  count: number;
  /** The caller's own part, formatted; absent when it is not known. */
  ownShare?: string | undefined;
}

export interface GroupExpensesListProps {
  groupId: string;
  items: readonly ExpenseListItem[];
  /** The row to highlight and scroll to once it is on screen. */
  focusedId?: string;
  hasMore: boolean;
  loadingMore: boolean;
  /** A translated reason the last "load more" failed. */
  loadMoreError: string | undefined;
  onLoadMore: () => void;
  /** A category filter is active (AC-15, AC-17). */
  filtered?: boolean;
  /** The list is one month of the group, so an empty page is a month-empty state (AC-16). */
  monthScoped?: boolean;
  /** Per currency, from the summary; shown above the rows while a filter is active (D10). */
  filteredTotals?: readonly FilteredTotalItem[];
  onClearFilter?: () => void;
  /** A translated reason the page after a filter change failed; the rows stay on screen. */
  reloadError?: string;
  /** The select of who paid, in the head of the list. */
  payerFilter?: ReactNode;
}

/** The expenses loaded so far; pure, the container owns the paging. */
export function GroupExpensesList({
  groupId,
  items,
  focusedId,
  hasMore,
  loadingMore,
  loadMoreError,
  onLoadMore,
  filtered = false,
  monthScoped = false,
  filteredTotals,
  onClearFilter,
  reloadError,
  payerFilter,
}: GroupExpensesListProps) {
  const t = useTranslations('groups.expenses');
  const tApp = useTranslations('app');
  const tList = useTranslations('groups.categoryViews.list');
  const tSummary = useTranslations('groups.categoryViews.summary');
  const focusedRow = useRef<HTMLLIElement>(null);
  const scrolledTo = useRef<string>(undefined);
  const focusedShown = focusedId !== undefined && items.some((item) => item.id === focusedId);

  useEffect(() => {
    if (!focusedShown || scrolledTo.current === focusedId) return;
    scrolledTo.current = focusedId;
    focusedRow.current?.scrollIntoView({ block: 'center' });
  }, [focusedShown, focusedId]);

  const failure =
    reloadError === undefined ? null : (
      <p role="alert" className="text-small text-destructive">
        {reloadError}
      </p>
    );

  if (items.length === 0) {
    const empty =
      filtered && monthScoped ? (
        <EmptyState
          icon={<SearchX aria-hidden="true" />}
          title={tList('noMatch.title')}
          description={tList('noMatch.description')}
          action={
            onClearFilter === undefined ? undefined : (
              <Button variant="outline" onClick={onClearFilter}>
                {tList('noMatch.clear')}
              </Button>
            )
          }
        />
      ) : (
        <ExpensesEmptyState groupId={groupId} month={monthScoped} />
      );
    return (
      <div className="grid grid-cols-1 gap-4">
        {failure}
        {payerFilter === undefined ? null : <div className="justify-self-end">{payerFilter}</div>}
        {empty}
        {hasMore ? (
          <Button variant="outline" disabled={loadingMore} onClick={onLoadMore}>
            {t('loadMore')}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {failure}
      <Panel title={t('label')} actions={payerFilter}>
        <LedgerHead
          labels={[
            t('columns.description'),
            t('columns.category'),
            t('columns.payer'),
            t('columns.date'),
            t('columns.amount'),
          ]}
        />
        <ul className="divide-y divide-border/70" aria-label={t('label')}>
          {items.map(({ id, ...row }) => {
            const focused = id === focusedId;
            return (
              <li
                key={id}
                ref={focused ? focusedRow : undefined}
                data-focused={focused ? 'true' : undefined}
                aria-current={focused ? 'true' : undefined}
                className={cn(focused && 'rounded-xl bg-accent')}
              >
                <ExpenseRow {...row} />
              </li>
            );
          })}
        </ul>
        {filteredTotals !== undefined && filteredTotals.length > 0 ? (
          <section
            aria-label={tList(filtered ? 'filteredTotal.label' : 'totals')}
            className="grid grid-cols-1 gap-2 rounded-lg bg-accent px-4 py-3 text-small text-accent-foreground"
          >
            {filteredTotals.map((entry) => (
              <p
                key={entry.currency}
                className="flex flex-wrap items-baseline justify-between gap-x-4"
              >
                <span>{tSummary('expenses', { count: entry.count })}</span>
                <span className="ml-auto grid justify-items-end tabular-nums">
                  <span className="font-medium">{entry.amount}</span>
                  {entry.ownShare === undefined ? null : (
                    <span className="text-caption">
                      {t('yourShare', { amount: entry.ownShare })}
                    </span>
                  )}
                </span>
              </p>
            ))}
          </section>
        ) : null}
      </Panel>
      {loadMoreError === undefined ? null : (
        <p role="alert" className="text-small text-destructive">
          {loadMoreError}
        </p>
      )}
      {hasMore ? (
        <Button variant="outline" disabled={loadingMore} onClick={onLoadMore}>
          {loadMoreError === undefined ? t('loadMore') : tApp('retry')}
        </Button>
      ) : null}
    </div>
  );
}
