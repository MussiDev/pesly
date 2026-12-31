import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface PageHeaderProps extends Omit<ComponentProps<'header'>, 'title'> {
  title: string;
  description?: string | undefined;
  actions?: ReactNode;
  /** `banner` is the lavender block that opens a page with no key figure of its own. */
  variant?: 'plain' | 'banner';
  /** Decorative, on a white tile; only the banner draws it. */
  icon?: ReactNode;
}

export function PageHeader({
  title,
  description,
  actions,
  variant = 'plain',
  icon,
  className,
  ...props
}: PageHeaderProps) {
  const banner = variant === 'banner';
  return (
    <header
      data-slot="page-header"
      data-variant={variant}
      className={cn(
        'flex flex-wrap items-center justify-between gap-4',
        banner && 'rounded-card bg-hero p-5 text-hero-foreground md:p-6',
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-1 basis-60 flex-wrap items-center gap-4">
        {banner && icon ? (
          <span
            aria-hidden="true"
            className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-hero-action/85 text-hero-action-foreground [&>svg]:size-6"
          >
            {icon}
          </span>
        ) : null}
        {/* With very large text the words go under the icon instead of past the edge. */}
        <div className="grid min-w-0 flex-1 basis-40 grid-cols-1 gap-1">
          <h1 className="text-title wrap-anywhere short:text-heading">{title}</h1>
          {description ? (
            <p className={cn('text-small', banner ? 'text-hero-muted' : 'text-muted-foreground')}>
              {description}
            </p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
