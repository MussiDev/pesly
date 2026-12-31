import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface EmptyStateProps extends Omit<ComponentProps<'div'>, 'title'> {
  /** Already translated by the caller: `components/ui/` never reads the message catalogs. */
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  headingAs?: 'h1' | 'h2' | 'h3';
  /** `page` fills the screen of a section with nothing in it, over the lavender waves. */
  size?: 'block' | 'page';
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  headingAs: Heading = 'h2',
  size = 'block',
  className,
  ...props
}: EmptyStateProps) {
  const page = size === 'page';
  return (
    <div
      data-slot="empty-state"
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-card px-6 py-10 text-center shadow-xs',
        page ? 'min-h-112 flex-1 bg-waves' : 'bg-card',
        className,
      )}
      {...props}
    >
      {icon ? (
        <div
          className={cn(
            'mb-1 flex items-center justify-center rounded-pill bg-accent text-accent-foreground',
            page ? 'size-28 ring-8 ring-accent/50 [&>svg]:size-12' : 'size-16 [&>svg]:size-7',
          )}
        >
          {icon}
        </div>
      ) : null}
      <Heading className={page ? 'text-title' : 'text-heading'}>{title}</Heading>
      {description ? (
        <p className="max-w-md text-small text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
