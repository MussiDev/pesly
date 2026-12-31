import { ArrowRight } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { buttonVariants } from './button';

interface PanelProps {
  title: string;
  description?: ReactNode;
  /** At the right of the title: a period picker, a link to the whole list… */
  actions?: ReactNode;
  headingAs?: 'h2' | 'h3';
  className?: string | undefined;
  children: ReactNode;
}

/** A white module: its title, what can be done with it, and its content. */
export function Panel({
  title,
  description,
  actions,
  headingAs: Heading = 'h2',
  className,
  children,
}: PanelProps) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      data-slot="panel"
      className={cn(
        'grid min-w-0 grid-cols-1 content-start gap-4 rounded-card bg-card p-4 text-card-foreground md:p-5',
        className,
      )}
    >
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="grid min-w-0 gap-0.5">
          <Heading id={id} className="text-heading">
            {title}
          </Heading>
          {description ? <p className="text-small text-muted-foreground">{description}</p> : null}
        </div>
        {/* A select fills whatever holds it: here it is only as wide as its options. */}
        {actions ? <div className="flex max-w-full items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** "See all": the way from a panel to the screen that has everything. */
export function PanelLink({
  href,
  label,
  children,
}: {
  href: string;
  /** Says of what, when the visible text alone does not. */
  label?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      className={buttonVariants({ variant: 'outline', size: 'sm' })}
    >
      {children}
      <ArrowRight aria-hidden />
    </Link>
  );
}
