import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const pageMainVariants = cva(
  'mx-auto flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-6 desk:pt-3 desk:pb-8',
  {
    variants: { width: { wide: 'max-w-7xl', reading: 'max-w-4xl' } },
    defaultVariants: { width: 'wide' },
  },
);

/** The `<main>` of a section page: one width, one padding and one gap for all of them. */
export function PageMain({
  width,
  className,
  ...props
}: ComponentProps<'main'> & VariantProps<typeof pageMainVariants>) {
  return <main className={cn(pageMainVariants({ width }), className)} {...props} />;
}
