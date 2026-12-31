'use client';

import { CircleCheck, Circle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type SubmitEvent } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { AuthField } from '@/features/auth/components/auth-field';
import { FormAlert } from '@/features/auth/components/form-alert';
import { useFocusInvalid } from '@/features/profile/use-focus-invalid';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import {
  PASSWORD_MIN_CHARACTERS,
  type ChangePasswordErrors,
  type ChangePasswordValues,
} from '../change-password';

export interface ChangePasswordFormProps {
  /** False for an account that only signs in with Google. */
  hasPassword: boolean;
  pending: boolean;
  done: boolean;
  errors: ChangePasswordErrors;
  onSubmit: (values: ChangePasswordValues) => void;
}

const EMPTY: ChangePasswordValues = { currentPassword: '', newPassword: '', confirmation: '' };

/** The current password, the new one twice, and what is still missing while it is typed. */
export function ChangePasswordForm({
  hasPassword,
  pending,
  done,
  errors,
  onSubmit,
}: ChangePasswordFormProps) {
  const t = useTranslations('security.password');
  const [values, setValues] = useState(EMPTY);
  const formRef = useFocusInvalid(errors);

  if (!hasPassword) {
    return (
      <Panel title={t('title')}>
        <p className="text-small text-muted-foreground">{t('googleOnly')}</p>
        <Link
          href="/forgot-password"
          className={buttonVariants({ variant: 'outline', className: 'justify-self-start' })}
        >
          {t('create')}
        </Link>
      </Panel>
    );
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(values);
  }

  const field = (name: keyof ChangePasswordValues) => ({
    name,
    type: 'password',
    required: true,
    value: values[name],
    error: errors.fields?.[name],
    onChange: (event: { target: { value: string } }) => {
      setValues((previous) => ({ ...previous, [name]: event.target.value }));
    },
  });
  const { currentPassword, newPassword, confirmation } = values;
  const checks = [
    { text: t('length'), met: Array.from(newPassword).length >= PASSWORD_MIN_CHARACTERS },
    { text: t('different'), met: newPassword !== '' && newPassword !== currentPassword },
    { text: t('match'), met: newPassword !== '' && newPassword === confirmation },
  ];

  return (
    <Panel title={t('title')} description={t('description')}>
      <form ref={formRef} className="grid gap-4" noValidate onSubmit={handleSubmit}>
        {done ? (
          <Alert variant="success" role="status">
            <CircleCheck aria-hidden />
            <AlertDescription>{t('done')}</AlertDescription>
          </Alert>
        ) : null}
        <FormAlert error={errors.form} />
        <AuthField
          label={t('current')}
          autoComplete="current-password"
          {...field('currentPassword')}
        />
        <AuthField label={t('new')} autoComplete="new-password" {...field('newPassword')} />
        <AuthField label={t('confirm')} autoComplete="new-password" {...field('confirmation')} />
        <ul aria-label={t('checks')} className="grid gap-1.5 text-small">
          {checks.map(({ text, met }) => (
            <li key={text} className="flex items-center gap-2">
              {met ? (
                <CircleCheck aria-hidden className="size-4 shrink-0 text-success" />
              ) : (
                <Circle aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              )}
              <span className={cn(!met && 'text-muted-foreground')}>{text}</span>
              <span className="sr-only">{met ? t('met') : t('unmet')}</span>
            </li>
          ))}
        </ul>
        <Button type="submit" disabled={pending}>
          {pending ? t('pending') : t('submit')}
        </Button>
      </form>
    </Panel>
  );
}
