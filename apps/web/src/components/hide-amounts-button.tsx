'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { setAmountsHidden, useAmountsHidden } from '@/lib/hidden-amounts';
import { cn } from '@/lib/utils';

/** The eye: hides every amount of the app on this device, and brings them back. */
export function HideAmountsButton({ className }: { className?: string }) {
  const t = useTranslations('app.amounts');
  const hidden = useAmountsHidden();
  const Icon = hidden ? EyeOff : Eye;
  return (
    <button
      type="button"
      aria-label={t(hidden ? 'show' : 'hide')}
      onClick={() => {
        setAmountsHidden(!hidden);
      }}
      className={cn(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-pill outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
}
