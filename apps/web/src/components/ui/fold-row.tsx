'use client';

import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface FoldRowProps {
  label: string;
  /** What the folded fields hold now, in one line. */
  value: string;
  /** Keeps the fields in sight, as when one of them has an error. */
  forceOpen?: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * Fields that already hold a sensible value, shown as one row that says it and opens on a tap.
 * They stay mounted while folded, so the form still reads and validates them.
 */
export function FoldRow({ label, value, forceOpen = false, children, className }: FoldRowProps) {
  const id = useId();
  const [toggled, setToggled] = useState(false);
  const open = toggled || forceOpen;

  return (
    <div className={cn('min-w-0 rounded-2xl border bg-card', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setToggled(!open);
        }}
        className="flex min-h-14 w-full min-w-0 items-center gap-3 rounded-2xl px-4 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-caption text-muted-foreground">{label}</span>
          <span className="text-small font-semibold wrap-anywhere">{value}</span>
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </button>
      <div id={id} hidden={!open} className="min-w-0 px-4 pb-4">
        <div className="grid min-w-0 grid-cols-1 gap-4">{children}</div>
      </div>
    </div>
  );
}
