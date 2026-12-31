import { cn } from '@/lib/utils';

/** How much of something is used or done, 0 to 100. The caller writes the figure beside it. */
export function Meter({
  percent,
  label,
  tone = 'normal',
}: {
  percent: number;
  /** Says it in words; without it the bar is decorative. */
  label?: string | undefined;
  tone?: 'normal' | 'over' | 'hero';
}) {
  return (
    <div
      data-slot="meter"
      className={cn(
        'h-2.5 min-w-0 flex-1 overflow-hidden rounded-pill',
        tone === 'hero' ? 'bg-hero-action/60' : 'bg-accent',
      )}
      {...(label === undefined
        ? { 'aria-hidden': true }
        : { role: 'img' as const, 'aria-label': label })}
    >
      <div
        className={cn('h-full rounded-pill', tone === 'over' ? 'bg-destructive' : 'bg-chart-1')}
        style={{ width: `${String(Math.min(100, Math.max(0, percent)))}%` }}
      />
    </div>
  );
}
