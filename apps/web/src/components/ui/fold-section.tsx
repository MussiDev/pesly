import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

/** Settings a screen needs now and then: folded under their name, so the figures come first. */
export function FoldSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <details className="group/fold rounded-card bg-card">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-card px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="grid gap-0.5">
          <span className="text-body font-semibold">{title}</span>
          {hint === undefined ? null : (
            <span className="text-caption text-muted-foreground">{hint}</span>
          )}
        </span>
        <ChevronDown
          aria-hidden
          className="size-5 shrink-0 text-muted-foreground transition-transform group-open/fold:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      {/* Its cards lose their own frame: a card drawn inside another reads as clutter. */}
      <div className="grid gap-2 divide-y divide-border/70 pb-2 [&_[data-slot=card]]:rounded-none [&_[data-slot=card]]:border-0 [&_[data-slot=card]]:shadow-none">
        {children}
      </div>
    </details>
  );
}
