'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { FormControl } from './form';

/** The password field of a form item, with a button that shows what was typed. */
export function PasswordControl({
  className,
  ...props
}: Omit<ComponentProps<typeof FormControl>, 'type'>) {
  const t = useTranslations('ui.password');
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <FormControl
        {...props}
        type={shown ? 'text' : 'password'}
        className={cn('pr-12', className)}
      />
      <button
        type="button"
        aria-label={shown ? t('hide') : t('show')}
        onClick={() => {
          setShown((value) => !value);
        }}
        className="absolute inset-y-0 right-0 my-auto grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-5"
      >
        {shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
      </button>
    </div>
  );
}
