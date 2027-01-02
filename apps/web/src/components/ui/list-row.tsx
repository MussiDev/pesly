import { cva } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Also usable on a link, the way `buttonVariants` is: `<Link className={listRowVariants(...)}>`. */
export const listRowVariants = cva('flex min-h-11 items-center gap-3 px-1 py-3', {
  variants: {
    interactive: {
      // Hover, press and focus-within: for rows whose child is a link or button, which owns the focus ring.
      true: 'cursor-pointer rounded-xl transition-colors hover:bg-surface focus-within:bg-surface active:bg-muted',
      false: '',
    },
  },
  defaultVariants: { interactive: false },
});

interface ListRowProps extends Omit<ComponentProps<'div'>, 'title' | 'ref'> {
  as?: 'div' | 'li';
  leading?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
  interactive?: boolean;
  /** Shows a long title whole instead of cutting it after two lines. */
  wrapTitle?: boolean;
  /** Lets a multi-line description wrap instead of being cut to one line. */
  wrapDescription?: boolean;
}

export function ListRow({
  as = 'div',
  leading,
  title,
  description,
  trailing,
  interactive = false,
  wrapTitle = false,
  wrapDescription = false,
  className,
  ...props
}: ListRowProps) {
  // `li` takes the same props as `div` here; the cast only keeps the handler types aligned.
  const Tag = as as 'div';
  return (
    <Tag
      data-slot="list-row"
      className={cn(listRowVariants({ interactive }), 'flex-wrap gap-y-1', className)}
      {...props}
    >
      {leading ? <div className="shrink-0">{leading}</div> : null}
      <div className="grid min-w-0 flex-1 basis-26 gap-0.5">
        <div className={cn('text-small font-medium break-words', !wrapTitle && 'line-clamp-2')}>
          {title}
        </div>
        {description ? (
          <div
            className={cn(
              'text-caption text-muted-foreground',
              wrapDescription ? 'break-words' : 'truncate',
            )}
          >
            {description}
          </div>
        ) : null}
      </div>
      {/* Goes to its own line rather than leave the title without room for a word. */}
      {trailing ? <div className="ml-auto max-w-full shrink-0">{trailing}</div> : null}
    </Tag>
  );
}
