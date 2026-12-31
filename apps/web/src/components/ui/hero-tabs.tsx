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
  /** The panel of the active tab, on the lavender card. */
  children: ReactNode;
}

/**
 * The lavender card with a segmented tab list at its top. The arrows, Home and End move between
 * the tabs, as in any tab list.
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
    <div
      data-slot="hero-tabs"
      className="grid min-w-0 gap-3 rounded-card bg-hero p-3 text-hero-foreground md:p-4"
    >
      <div
        ref={list}
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="flex min-w-0 flex-wrap gap-0.5 rounded-xl bg-hero-glow/45 p-1"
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
                'min-h-11 min-w-0 flex-auto rounded-lg px-2 text-small font-medium text-hero-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected && 'bg-card text-card-foreground shadow-xs',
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
        className="min-w-0 px-2 pb-1"
      >
        {children}
      </div>
    </div>
  );
}
