'use client';

import { Lock, Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import {
  FormControl,
  FormDescription,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { PasswordControl } from '@/components/ui/password-control';
import { cn } from '@/lib/utils';
import type { ErrorMessageKey } from '../form-errors';

interface AuthFieldProps extends ComponentProps<typeof FormControl> {
  label: string;
  description?: string;
  error: ErrorMessageKey | undefined;
}

/** A labelled input with its hint and its inline error, as every auth form lays them out. */
export function AuthField({
  label,
  description,
  error,
  type,
  className,
  ...inputProps
}: AuthFieldProps) {
  const t = useTranslations('errors');
  const Icon = type === 'password' ? Lock : type === 'email' ? Mail : undefined;
  return (
    <FormItem invalid={Boolean(error)} hasDescription={Boolean(description)}>
      <FormLabel>{label}</FormLabel>
      <div className="relative">
        {Icon === undefined ? null : (
          <Icon
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-3.5 z-10 my-auto size-5 text-muted-foreground"
          />
        )}
        {type === 'password' ? (
          <PasswordControl {...inputProps} className={cn('pl-11', className)} />
        ) : (
          <FormControl
            {...inputProps}
            type={type}
            className={cn(Icon !== undefined && 'pl-11', className)}
          />
        )}
      </div>
      {description ? <FormDescription>{description}</FormDescription> : null}
      <FormMessage>{error ? t(error) : null}</FormMessage>
    </FormItem>
  );
}
