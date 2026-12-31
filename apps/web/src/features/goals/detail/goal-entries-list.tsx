'use client';

import {
  GOAL_ENTRIES_PAGE_SIZE_MAX,
  type GoalEntryResponse,
  type GoalResponse,
} from '@pesly/shared';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/icon-tile';
import { Panel } from '@/components/ui/panel';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import type { Locale } from '@/i18n/routing';
import { formatDateTime } from '@/lib/format-amount';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

interface GoalEntriesListProps {
  entries: ReadonlyArray<GoalEntryResponse>;
  currency: GoalResponse['currency'];
  hasMore: boolean;
  loadingMore: boolean;
  /** Why the last "load more" failed; the shown entries stay. */
  moreError: ErrorMessageKey | null;
  onLoadMore: () => void;
}

/** The entries of a goal, newest first, with the control that asks for more. */
export function GoalEntriesList({
  entries,
  currency,
  hasMore,
  loadingMore,
  moreError,
  onLoadMore,
}: GoalEntriesListProps) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('goals.detail.entries');
  const tErrors = useTranslations('errors');
  const tApp = useTranslations('app');
  const locale = useLocale();
  const language: Locale = locale === 'en' ? 'en' : 'es';
  const timeZone = useTimeZone() ?? 'UTC';

  return (
    <Panel title={t('title')}>
      {entries.length >= GOAL_ENTRIES_PAGE_SIZE_MAX ? (
        <p className="text-small text-muted-foreground">
          {t('latestNote', { count: GOAL_ENTRIES_PAGE_SIZE_MAX })}
        </p>
      ) : null}
      {entries.length === 0 ? (
        <p>{t('empty')}</p>
      ) : (
        <ul className="divide-y divide-border/70">
          {entries.map((entry) => (
            <li key={entry.id} className="flex items-center justify-between gap-3 py-3">
              <IconTile>
                {entry.kind === 'contribution' ? <ArrowDownLeft /> : <ArrowUpRight />}
              </IconTile>
              <div className="grid min-w-0 flex-1">
                {entry.note == null ? null : (
                  <span className="text-small font-medium wrap-anywhere">{entry.note}</span>
                )}
                <span className={entry.note == null ? 'text-small font-medium' : 'text-caption'}>
                  {t(entry.kind)}
                </span>
                <span className="text-caption text-muted-foreground">
                  {formatDateTime(entry.createdAt, timeZone, language)}
                </span>
              </div>
              <span className="flex text-small font-medium tabular-nums">
                <span aria-hidden="true">{entry.kind === 'contribution' ? '+' : '−'}</span>
                <span>{formatMoney(BigInt(entry.amount), currency, language)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {moreError !== null ? (
        <div role="alert" className="grid gap-2 text-small text-destructive">
          <p>{tErrors(moreError)}</p>
          <Button variant="outline" disabled={loadingMore} onClick={onLoadMore}>
            {tApp('retry')}
          </Button>
        </div>
      ) : hasMore ? (
        <Button variant="outline" disabled={loadingMore} onClick={onLoadMore}>
          {t('loadMore')}
        </Button>
      ) : null}
    </Panel>
  );
}
