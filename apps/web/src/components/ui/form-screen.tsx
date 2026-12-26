import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface FormScreenProps {
  title: string;
  description?: string;
  /** `h2` for a form that opens inside a screen that already has its title. */
  as?: 'h1' | 'h2';
  children: ReactNode;
}

/** A form that is its own screen: the title, then the form on the page background, no outer card. */
export function FormScreen({ title, description, as: Heading = 'h1', children }: FormScreenProps) {
  return (
    <section className="grid min-w-0 grid-cols-1 gap-4">
      <header className="grid gap-1">
        <Heading className={cn(Heading === 'h1' ? 'text-title' : 'text-heading font-semibold')}>
          {title}
        </Heading>
        {description ? <p className="text-small text-muted-foreground">{description}</p> : null}
      </header>
      {children}
    </section>
  );
}
