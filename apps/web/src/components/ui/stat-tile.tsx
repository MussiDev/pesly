import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** The row of tiles; its children are `StatTile`. */
export function StatTiles({
  label,
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <dl
      aria-label={label}
      data-slot="stat-tiles"
      className={cn(
        // Two columns, or one where a tile would be too narrow for an amount in the millions.
        'grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,max(9rem,40%)),1fr))] gap-3 md:grid-cols-3',
        className,
      )}
    >
      {children}
    </dl>
  );
}

/** One figure with its name. Already formatted: a line per currency, never added up. */
export function StatTile({
  icon,
  label,
  values,
  hint,
  highlighted = false,
  className,
}: {
  icon?: ReactNode;
  label: string;
  values: readonly string[];
  hint?: string | undefined;
  /** The one the screen is about. */
  highlighted?: boolean;
  className?: string;
}) {
  return (
    <div
      data-slot="stat-tile"
      className={cn(
        'grid min-w-0 content-start gap-1.5 rounded-card p-3 sm:p-4',
        highlighted ? 'bg-accent text-accent-foreground' : 'bg-card',
        className,
      )}
    >
      <dt className="flex min-w-0 items-center gap-2 text-small">
        {icon ? (
          <span aria-hidden="true" className="shrink-0 text-accent-foreground [&>svg]:size-5">
            {icon}
          </span>
        ) : null}
        <span className="min-w-0 wrap-anywhere">{label}</span>
      </dt>
      {values.map((value) => (
        <dd key={value} className="text-body wrap-anywhere tabular-nums sm:text-heading">
          {value}
        </dd>
      ))}
      {hint ? <dd className="text-caption text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

/** Name and value pairs one under the other, for the summary panels. */
export function FactList({
  facts,
}: {
  facts: readonly { icon?: ReactNode; label: string; value: ReactNode }[];
}) {
  return (
    <dl className="grid divide-y divide-border/70">
      {facts.map((fact) => (
        <div
          key={fact.label}
          className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2 text-small"
        >
          <dt className="flex min-w-0 items-center gap-2.5">
            {fact.icon ? (
              <span aria-hidden="true" className="shrink-0 text-accent-foreground [&>svg]:size-4.5">
                {fact.icon}
              </span>
            ) : null}
            {fact.label}
          </dt>
          <dd className="ml-auto text-right wrap-anywhere tabular-nums">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
