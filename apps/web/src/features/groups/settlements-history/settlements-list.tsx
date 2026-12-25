'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { SettlementRow, type SettlementRowData } from './settlement-row';

interface SettlementsListProps {
  rows: SettlementRowData[];
  hasMore: boolean;
  loadingMore: boolean;
  moreFailed: boolean;
  onLoadMore: () => void;
  onDelete: (id: string) => void;
  onConfirmDelete: (id: string) => void;
  onCancelDelete: () => void;
  onRetry: (id: string) => void;
  onDiscard: (id: string) => void;
}

/** The loaded settlements, newest first, with the control that follows the cursor. */
export function SettlementsList({
  rows,
  hasMore,
  loadingMore,
  moreFailed,
  onLoadMore,
  onDelete,
  onConfirmDelete,
  onCancelDelete,
  onRetry,
  onDiscard,
}: SettlementsListProps) {
  const t = useTranslations('groups.settlements');
  const tApp = useTranslations('app');

  return (
    <div className="grid grid-cols-1 gap-3">
      <ul aria-label={t('listLabel')} className="divide-y divide-border">
        {rows.map((row) => (
          <SettlementRow
            key={row.id}
            row={row}
            onDelete={() => {
              onDelete(row.id);
            }}
            onConfirmDelete={() => {
              onConfirmDelete(row.id);
            }}
            onCancelDelete={onCancelDelete}
            onRetry={() => {
              onRetry(row.id);
            }}
            onDiscard={() => {
              onDiscard(row.id);
            }}
          />
        ))}
      </ul>
      {moreFailed ? (
        <div role="alert" className="grid grid-cols-1 gap-2 text-small text-destructive">
          <p>{t('loadMoreFailed')}</p>
          <Button variant="outline" disabled={loadingMore} onClick={onLoadMore}>
            {tApp('retry')}
          </Button>
        </div>
      ) : hasMore ? (
        <Button variant="outline" disabled={loadingMore} onClick={onLoadMore}>
          {t('loadMore')}
        </Button>
      ) : null}
    </div>
  );
}
