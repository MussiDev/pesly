import type { ReactNode } from 'react';
import { figureStyle } from '@/lib/figure-em';
import { cn } from '@/lib/utils';
import { SoftDecimals } from './amount';

export interface HeroRow {
  label: string;
  /** Already formatted; one per currency, never added up. */
  values: readonly string[];
}

interface HeroCardProps {
  /** The accessible name of the block. */
  label: string;
  /** What the key figure is. */
  title?: string;
  /** Already formatted; the first one leads and the rest follow smaller. None while they load. */
  figures?: readonly string[];
  rows?: readonly HeroRow[];
  /** Above the figure: a month stepper, for instance. It keeps its place, and the focus, in every state. */
  header?: ReactNode;
  /** Below the figures: a note or an action. */
  children?: ReactNode;
}

/**
 * The navy card that opens a screen: its key figure, big, and what goes with it under a hairline.
 * Every screen says its one number the same way; anything else goes on the plain cards below.
 */
export function HeroCard({
  label,
  title,
  figures = [],
  rows = [],
  header,
  children,
}: HeroCardProps) {
  return (
    <section
      aria-label={label}
      data-slot="hero-card"
      className="grid min-w-0 grid-cols-1 gap-3 rounded-card bg-hero px-5 pt-4.5 pb-5 text-hero-foreground"
    >
      {header}
      {figures.length === 0 ? null : (
        <dl className="grid min-w-0 gap-3">
          <div className="grid min-w-0 gap-1">
            <dt className="text-small text-hero-muted">{title}</dt>
            {figures.map((figure, index) => (
              <dd
                key={index}
                className={cn(
                  '@container min-w-0 font-bold tabular-nums',
                  index === 0
                    ? 'text-display'
                    : 'text-heading [--figure-max:var(--text-heading)]',
                )}
              >
                <span className="fit-figure" style={figureStyle(figure)}>
                  <SoftDecimals text={figure} />
                </span>
              </dd>
            ))}
          </div>
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-hero-foreground/15 pt-3 text-small"
            >
              <dt className="min-w-0 text-hero-muted">{row.label}</dt>
              {row.values.map((value, index) => (
                <dd
                  key={index}
                  className={cn(
                    'font-semibold wrap-anywhere tabular-nums',
                    // Several currencies sit one under the other, at the same edge.
                    row.values.length > 1 && 'basis-full text-right',
                  )}
                >
                  {value}
                </dd>
              ))}
            </div>
          ))}
        </dl>
      )}
      {children}
    </section>
  );
}
