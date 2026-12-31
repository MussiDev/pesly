import type { ReactNode } from 'react';

const RADIUS = 56;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** How much of one thing is done. Decorative: the caller writes the figure as text beside it. */
export function ProgressRing({ percent, children }: { percent: number; children?: ReactNode }) {
  const filled = CIRCUMFERENCE * (Math.min(100, Math.max(0, percent)) / 100);
  return (
    <div aria-hidden="true" data-slot="progress-ring" className="relative aspect-square w-full">
      <svg viewBox="0 0 140 140" fill="none" className="size-full -rotate-90">
        <circle cx={70} cy={70} r={RADIUS} strokeWidth={18} className="stroke-accent" />
        <circle
          cx={70}
          cy={70}
          r={RADIUS}
          strokeWidth={18}
          strokeDasharray={`${String(filled)} ${String(CIRCUMFERENCE)}`}
          className="stroke-chart-1"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-heading">{children}</span>
    </div>
  );
}
