import { percentOf, scaleTop } from '@/lib/chart-scale';
import { cn } from '@/lib/utils';

export interface ChartColumn {
  key: string;
  /** Under the column; short. */
  label: string;
  /** Above the baseline, minor units. */
  up: bigint;
  /** Below the baseline, as a positive amount. */
  down?: bigint;
  /** Everything the column says, in words: read aloud and shown on hover. */
  description: string;
  /** The one the screen is about, e.g. the current month. */
  highlighted?: boolean;
}

interface ColumnChartProps {
  /** The accessible name of the chart. */
  label: string;
  columns: readonly ChartColumn[];
  /** The text of an axis value; an empty string while the amounts are hidden. */
  formatTick: (value: bigint) => string;
  /** The names of the two halves of a mirrored chart. */
  legend?: { up: string; down: string };
  /** What the chart covers, in one sentence, for who does not see it. */
  summary?: string;
  className?: string;
}

/** How many labels fit on a phone and on a wide screen before they touch. */
const PHONE_LABELS = 6;
const WIDE_LABELS = 16;

const largest = (values: readonly bigint[]) => values.reduce((a, b) => (b > a ? b : a), 0n);

/**
 * Columns over a scale, with a second series mirrored under the baseline when there is one. The
 * list under the drawing is the drawing: each column carries its values as text.
 */
export function ColumnChart({
  label,
  columns,
  formatTick,
  legend,
  summary,
  className,
}: ColumnChartProps) {
  // With one column pointed out, the others step back.
  const hasHighlight = columns.some((column) => column.highlighted === true);
  const top = scaleTop(largest(columns.map((column) => column.up)));
  const deepest = largest(columns.map((column) => column.down ?? 0n));
  const bottom = deepest > 0n ? scaleTop(deepest) : 0n;
  const span = top + bottom;
  const ticks = [top, top / 2n, 0n, ...(bottom > 0n ? [-bottom] : [])].filter(
    // Two labels closer than an eighth of the height would overlap.
    (tick, index, all) => index === 0 || ((all[index - 1] ?? 0n) - tick) * 8n >= span,
  );
  const every = (limit: number) => Math.max(1, Math.ceil(columns.length / limit));
  const phoneStep = every(PHONE_LABELS);
  const wideStep = every(WIDE_LABELS);

  return (
    <figure aria-label={label} data-slot="column-chart" className={cn('grid gap-3', className)}>
      {summary === undefined ? null : <figcaption className="sr-only">{summary}</figcaption>}
      {legend ? <ChartLegend entries={[legend.up, legend.down]} /> : null}
      <div className="flex min-w-0 gap-2">
        <div
          aria-hidden="true"
          className="relative h-44 w-12 shrink-0 text-caption text-muted-foreground md:h-52"
        >
          {ticks.map((tick) => (
            <span
              key={tick.toString()}
              data-tick=""
              className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
              style={{ top: percentOf(top - tick, span) }}
            >
              {formatTick(tick)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-44 md:h-52">
            {ticks.map((tick) => (
              <span
                key={tick.toString()}
                className={cn(
                  'absolute inset-x-0 border-t',
                  tick === 0n ? 'border-input/60' : 'border-border/70',
                )}
                style={{ top: percentOf(top - tick, span) }}
              />
            ))}
          </div>
          <ul className="relative flex min-w-0">
            {columns.map((column, index) => {
              const fromEnd = columns.length - 1 - index;
              return (
                <li key={column.key} className="group min-w-0 flex-1 rounded-sm hover:bg-accent/50">
                  <span className="sr-only">{column.description}</span>
                  <span aria-hidden="true" className="relative block h-44 md:h-52">
                    <span
                      data-bar="up"
                      className={cn(
                        'absolute inset-x-[18%] mx-auto max-w-12 rounded-t-sm',
                        hasHighlight && !column.highlighted ? 'bg-chart-2' : 'bg-chart-1',
                      )}
                      style={{
                        bottom: percentOf(bottom, span),
                        height: percentOf(column.up > 0n ? column.up : 0n, span),
                      }}
                    />
                    {column.down === undefined ? null : (
                      <span
                        data-bar="down"
                        className="absolute inset-x-[18%] mx-auto max-w-12 rounded-b-sm bg-chart-2"
                        style={{
                          top: percentOf(top, span),
                          height: percentOf(column.down > 0n ? column.down : 0n, span),
                        }}
                      />
                    )}
                    <span
                      className={cn(
                        'pointer-events-none absolute top-0 z-10 hidden w-max max-w-56 rounded-lg border bg-popover px-3 py-2 text-caption text-popover-foreground shadow-md group-hover:block',
                        index * 2 < columns.length ? 'left-0' : 'right-0',
                      )}
                    >
                      {column.description}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="flex h-6 items-end justify-center text-caption whitespace-nowrap text-muted-foreground"
                  >
                    <span
                      className={cn(
                        fromEnd % phoneStep !== 0 && 'max-md:hidden',
                        fromEnd % wideStep !== 0 && 'md:hidden',
                      )}
                    >
                      {column.label}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </figure>
  );
}

const SWATCH = ['bg-chart-1', 'bg-chart-2'] as const;

/** The names of the series, in ink; the square beside each carries its colour. */
export function ChartLegend({ entries }: { entries: readonly [string, string] }) {
  return (
    <p className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-caption">
      {entries.map((entry, index) => (
        <span key={entry} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={cn('size-3 rounded-xs', SWATCH[index])} />
          {entry}
        </span>
      ))}
    </p>
  );
}
