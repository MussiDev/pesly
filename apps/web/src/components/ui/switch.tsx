import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

interface SwitchProps extends Omit<ComponentProps<'button'>, 'onChange' | 'role' | 'type'> {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** On or off, with effect at once. The caller names it with `aria-label` or `aria-labelledby`. */
export function Switch({ checked, onChange, className, ...props }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-slot="switch"
      onClick={() => {
        onChange(!checked);
      }}
      className={cn(
        'inline-flex h-11 w-12 shrink-0 items-center rounded-pill outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          'flex w-full rounded-pill p-1 transition-colors motion-reduce:transition-none',
          checked ? 'justify-end bg-primary' : 'justify-start bg-input',
        )}
      >
        <span className="size-4.5 rounded-pill bg-card" />
      </span>
    </button>
  );
}
