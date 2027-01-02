import { Fragment, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Fixed first and last columns, so every row lines up with the head although each is its own grid. */
const COLUMNS =
  'xl:grid xl:grid-cols-[2.5rem_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.3fr)_5.5rem_9.5rem]';

/** The names of the columns. Decorative: on a phone there are no columns, and each cell says itself. */
export function LedgerHead({
  labels,
}: {
  labels: readonly [title: string, ...cells: string[], amount: string];
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'hidden gap-3 rounded-lg bg-surface px-1 py-2.5 text-small font-medium',
        COLUMNS,
      )}
    >
      <span />
      {labels.map((label, index) => (
        <span key={label} className={cn(index === labels.length - 1 && 'pr-1 text-right')}>
          {label}
        </span>
      ))}
    </div>
  );
}

interface LedgerRowProps {
  leading: ReactNode;
  title: ReactNode;
  /** Three cells: columns on a wide screen, one line under the title on a phone. `null` is empty. */
  cells: readonly [ReactNode, ReactNode, ReactNode];
  trailing: ReactNode;
  /** Shows the whole title instead of cutting it at two lines: for names the person must read. */
  wrapTitle?: boolean;
}

export function LedgerRow({ leading, title, cells, trailing, wrapTitle = false }: LedgerRowProps) {
  const last = cells.findLastIndex((cell) => cell !== null);
  return (
    <div
      data-slot="ledger-row"
      className={cn('flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-1 py-2.5', COLUMNS)}
    >
      <div className="shrink-0">{leading}</div>
      <div className="grid min-w-0 flex-1 basis-26 gap-0.5 xl:contents">
        <div className={cn('text-small font-medium break-words', !wrapTitle && 'line-clamp-2')}>
          {title}
        </div>
        <div className="text-caption break-words text-muted-foreground xl:contents">
          {cells.map((cell, index) =>
            cell === null ? (
              <span key={index} className="max-xl:hidden" />
            ) : (
              <Fragment key={index}>
                <span className="min-w-0 xl:text-small xl:wrap-anywhere">{cell}</span>
                {index < last ? (
                  <span aria-hidden="true" className="xl:hidden">
                    {' · '}
                  </span>
                ) : null}
              </Fragment>
            ),
          )}
        </div>
      </div>
      {/* Goes to its own line rather than leave the title without room for a word. */}
      <div className="ml-auto max-w-full shrink-0 xl:justify-self-end">{trailing}</div>
    </div>
  );
}
