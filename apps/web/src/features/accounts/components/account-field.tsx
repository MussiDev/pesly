'use client';

import { ACCOUNT_NAME_MAX_LENGTH } from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { useId, type ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export interface AccountFieldControlProps {
  id: string;
  'aria-invalid': boolean;
  'aria-describedby': string | undefined;
}

interface AccountFieldProps {
  label: string;
  hint?: string;
  /** A full catalog path (`accounts.errors.…`, `errors.…`); `undefined` when the field is fine. */
  error: string | undefined;
  /** The `{max}` of the message when it is not the name length (the formatted amount limit). */
  max?: string;
  /** `hero` for a field on the navy card. */
  tone?: 'default' | 'hero';
  /** Renders the input or select with the id and ARIA attributes that tie it to label and message. */
  children: (control: AccountFieldControlProps) => ReactNode;
}

/**
 * A labelled control with its hint and inline error. Messages come from two catalog namespaces
 * (`accounts` and `errors`), so it translates by full path.
 */
export function AccountField({
  label,
  hint,
  error,
  max,
  tone = 'default',
  children,
}: AccountFieldProps) {
  const t = useTranslations();
  const id = useId();
  const hero = tone === 'hero';
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-message` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cn('grid min-w-0', hero ? 'gap-1 text-center' : 'gap-2')}>
      <Label
        htmlFor={id}
        data-error={Boolean(error)}
        className={
          hero ? 'justify-center text-small text-hero-muted' : 'data-[error=true]:text-destructive'
        }
      >
        {label}
      </Label>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': describedBy || undefined,
      })}
      {hint ? (
        <p
          id={`${id}-hint`}
          className={cn('text-small', hero ? 'text-hero-muted' : 'text-muted-foreground')}
        >
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={`${id}-message`}
          className={cn(
            'text-small',
            hero ? 'font-semibold text-hero-foreground' : 'text-destructive',
          )}
        >
          {t(error, { max: max ?? ACCOUNT_NAME_MAX_LENGTH })}
        </p>
      ) : null}
    </div>
  );
}
