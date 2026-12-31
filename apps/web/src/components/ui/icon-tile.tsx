import { cva, type VariantProps } from 'class-variance-authority';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const iconTileVariants = cva(
  'inline-flex shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground',
  {
    variants: {
      size: { sm: 'size-9 [&>svg]:size-4.5', md: 'size-11 [&>svg]:size-5' },
    },
    defaultVariants: { size: 'sm' },
  },
);

/** The lavender square behind an icon. Decorative: the text beside it always says the same. */
export function IconTile({
  size,
  className,
  children,
}: VariantProps<typeof iconTileVariants> & { className?: string; children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      data-slot="icon-tile"
      className={cn(iconTileVariants({ size }), className)}
    >
      {children}
    </span>
  );
}
