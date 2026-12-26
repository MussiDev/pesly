'use client';

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface HeroTab<T extends string> {
  value: T;
  label: string;
}

interface HeroTabsProps<T extends string> {
  /** The accessible name of the tab list. */
  label: string;
  tabs: readonly HeroTab<T>[];
  value: T;
  onChange: (value: T) => void;
  /** The panel of the active tab, on the navy card. */
  children: ReactNode;
}

/**
 * The navy card with its tabs attached: the active one takes the card's colour and flows into it
 * with concave corners. The arrows, Home and End move between the tabs, as in any tab list.
 */
export function HeroTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  children,
}: HeroTabsProps<T>) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const active = tabs.findIndex((tab) => tab.value === value);

  const select = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length];
    if (next === undefined) return;
    onChange(next.value);
    list.current?.querySelector<HTMLElement>(`[data-tab="${next.value}"]`)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const target = {
      ArrowRight: active + 1,
      ArrowLeft: active - 1,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    select(target);
  };

  return (
    <div data-slot="hero-tabs" className="min-w-0">
      <div
        ref={list}
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="flex min-w-0"
      >
        {tabs.map((tab, index) => {
          const selected = index === active;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              id={`${id}-${tab.value}`}
              data-tab={tab.value}
              aria-selected={selected}
              aria-controls={`${id}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                onChange(tab.value);
              }}
              className={cn(
                'relative min-h-11 min-w-0 flex-auto rounded-t-2xl px-2 text-small font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected ? 'bg-hero-from text-hero-foreground' : 'text-muted-foreground',
                // The first and last tabs meet the card's own edge: no corner to round there.
                selected && index > 0 && 'hero-tab-left',
                selected && index < tabs.length - 1 && 'hero-tab-right',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${value}`}
        className={cn(
          'min-w-0 rounded-card bg-hero-from px-5 pt-4 pb-5 text-hero-foreground',
          active === 0 && 'rounded-tl-none',
          active === tabs.length - 1 && 'rounded-tr-none',
        )}
      >
        {children}
      </div>
    </div>
  );
}
