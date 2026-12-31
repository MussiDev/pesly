import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

export interface DonutSegment {
  key: string;
  label: string;
  /** Integer share in basis points, as a number or a bigint; the legend prints it as given. */
  basisPoints: bigint | number;
  /** Already formatted; the legend shows it beside the share. */
  amount?: string | undefined;
  /** Where the legend row goes. */
  href?: string | undefined;
}

interface DonutChartProps {
  /** The accessible name of the chart, e.g. "Composition by instrument type". */
  label: string;
  segments: readonly DonutSegment[];
  /** Locale-aware percentage text for a share in basis points. */
  formatPercent: (basisPoints: bigint | number) => string;
  /** Shown in the hole of the ring. */
  centre?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** Off when the caller lists the parts itself, in the same order. */
  legend?: boolean;
  className?: string;
}

// Full class names so Tailwind finds them; segments beyond the fifth reuse the palette in order.
const ARC_CLASSES = [
  'stroke-chart-1',
  'stroke-chart-2',
  'stroke-chart-3',
  'stroke-chart-4',
  'stroke-chart-5',
] as const;
const DOT_CLASSES = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5'] as const;

const SIZE_CLASSES = { sm: 'w-24', md: 'w-32', lg: 'w-44' } as const;

const RADIUS = 56;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** Visible gap between two arcs, in the same units as the circumference. */
const GAP = 2;

/** Only positive integers draw: zero, negative, fractional and non-finite weights are dropped. */
function isWeight(value: bigint | number): boolean {
  return typeof value === 'bigint' ? value > 0n : Number.isInteger(value) && value > 0;
}

/**
 * A donut drawn as stroked circles. The geometry is a drawing concern, not money: the shares come
 * in as integers and are only turned into arc lengths here. The legend repeats every share as text,
 * so the chart is never the only carrier of its meaning.
 */
export function DonutChart({
  label,
  segments,
  formatPercent,
  centre,
  size = 'md',
  legend = true,
  className,
}: DonutChartProps) {
  const positive = segments.filter((segment) => isWeight(segment.basisPoints));
  if (positive.length === 0) return null;

  // Drawing geometry only: the shares are small integers, so the conversion is exact.
  const weights = positive.map((segment) => Number(segment.basisPoints));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let offset = 0;
  const arcs = positive.map((segment, index) => {
    const length = (CIRCUMFERENCE * (weights[index] ?? 0)) / total;
    const visible = positive.length > 1 ? Math.max(length - GAP, 0.5) : length;
    const arc = { segment, index, dash: `${visible} ${CIRCUMFERENCE - visible}`, offset: -offset };
    offset += length;
    return arc;
  });

  return (
    <figure
      data-slot="donut-chart"
      className={cn('flex min-w-0 flex-wrap items-center gap-5', className)}
    >
      <div className={cn('relative mx-auto aspect-square max-w-full shrink-0', SIZE_CLASSES[size])}>
        <svg
          viewBox="0 0 140 140"
          role="img"
          aria-label={label}
          fill="none"
          className="size-full -rotate-90"
        >
          {arcs.map(({ segment, index, dash, offset: arcOffset }) => (
            <circle
              key={segment.key}
              data-segment={segment.key}
              cx={70}
              cy={70}
              r={RADIUS}
              strokeWidth={18}
              strokeDasharray={dash}
              strokeDashoffset={arcOffset}
              className={ARC_CLASSES[index % ARC_CLASSES.length]}
            />
          ))}
        </svg>
        {centre ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            {centre}
          </div>
        ) : null}
      </div>
      {legend ? (
        <ul className="grid min-w-0 flex-1 basis-44 grid-cols-1">
          {arcs.map(({ segment, index }) => {
            const row = (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-3 shrink-0 rounded-xs',
                    DOT_CLASSES[index % DOT_CLASSES.length],
                  )}
                />
                <span className="min-w-0 flex-1 truncate">{segment.label}</span>
                {segment.amount === undefined ? null : (
                  <span className="text-muted-foreground tabular-nums">{segment.amount}</span>
                )}
                <span className="w-12 text-right font-medium tabular-nums">
                  {formatPercent(segment.basisPoints)}
                </span>
              </>
            );
            const rowClass = 'flex min-h-9 min-w-0 items-center gap-2 text-small';
            return (
              <li key={segment.key} className="min-w-0">
                {segment.href === undefined ? (
                  <span className={rowClass}>{row}</span>
                ) : (
                  <Link
                    href={segment.href}
                    className={cn(
                      rowClass,
                      'min-h-11 rounded-md outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring',
                    )}
                  >
                    {row}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </figure>
  );
}

/** The figure in the hole of a ring, with what it is under or over it. */
export function DonutCentre({ label, value }: { label: string; value: string }) {
  return (
    <>
      <span className="text-caption text-muted-foreground">{label}</span>
      <span className="max-w-full text-small font-medium wrap-anywhere tabular-nums">{value}</span>
    </>
  );
}
