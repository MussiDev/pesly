import type { ReactNode } from 'react';
import { figureStyle } from '@/lib/figure-em';
import { cn } from '@/lib/utils';
import { SoftDecimals } from './amount';

export interface HeroRow {
  label: string;
  /** Already formatted; one per currency, never added up. */
  values: readonly string[];
  /** Decorative; the label says the same. */
  icon?: ReactNode;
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
  /** `plain` is a white module, for a screen whose lavender card is another one. */
  tone?: 'hero' | 'plain';
  className?: string;
}

/**
 * The lavender card that opens a screen: its key figure, big, and what goes with it, under a
 * hairline on a phone and beside it on a wide screen. Every screen says its one number the same
 * way; anything else goes on the white modules below.
 */
export function HeroCard({
  label,
  title,
  figures = [],
  rows = [],
  header,
  children,
  tone = 'hero',
  className,
}: HeroCardProps) {
  return (
    <section
      aria-label={label}
      data-slot="hero-card"
      className={cn(
        'grid min-w-0 grid-cols-1 content-center gap-3 rounded-card px-5 pt-4.5 pb-5 md:px-7 md:py-6',
        tone === 'hero' ? 'bg-hero text-hero-foreground' : 'bg-card text-card-foreground',
        className,
      )}
    >
      {header}
      {figures.length === 0 ? null : (
        <dl
          className={cn(
            'grid min-w-0 gap-3 md:items-center',
            rows.length > 0 && 'md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-x-8 md:gap-y-0',
          )}
        >
          <div
            className="grid min-w-0 gap-1 md:row-span-full"
            style={rows.length > 1 ? { gridRowEnd: `span ${String(rows.length)}` } : undefined}
          >
            <dt className="text-small text-hero-muted">{title}</dt>
            {figures.map((figure, index) => (
              <dd
                key={index}
                className={cn(
                  '@container min-w-0 tabular-nums',
                  index === 0
                    ? 'text-display md:[--figure-max:2.5rem]'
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
              className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-current/15 pt-3 text-small md:col-start-2 md:border-t-0 md:border-l md:py-1.5 md:pl-8"
            >
              <dt className="flex min-w-0 items-center gap-2 text-hero-muted">
                {row.icon ? (
                  <span aria-hidden="true" className="shrink-0 [&>svg]:size-5">
                    {row.icon}
                  </span>
                ) : null}
                {row.label}
              </dt>
              {row.values.map((value, index) => (
                <dd
                  key={index}
                  className={cn(
                    'font-medium wrap-anywhere tabular-nums md:text-body',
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
