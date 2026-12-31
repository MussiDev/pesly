'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type SubmitEvent } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type { FormErrors } from '../form-errors';
import { readField } from '../read-field';
import { useFocusFirstInvalid } from '../use-focus-first-invalid';
import { AuthField } from './auth-field';
import { FormAlert } from './form-alert';
import { GoogleSignInOption } from './google-sign-in-button';

export interface SignInFormValues {
  email: string;
  password: string;
  /** False: the session ends with the browser. */
  remember: boolean;
}

export interface SignInFormProps {
  pending: boolean;
  errors: FormErrors;
  /** `GET /auth/google/start` on the API; without it the screen offers no Google sign-in. */
  googleStartUrl?: string;
  onSubmit: (values: SignInFormValues) => void;
}

export function SignInForm({ pending, errors, googleStartUrl, onSubmit }: SignInFormProps) {
  const t = useTranslations('auth');
  const formRef = useFocusFirstInvalid(errors);
  const rememberId = useId();
  const [remember, setRemember] = useState(true);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit({
      email: readField(event.currentTarget, 'email'),
      password: readField(event.currentTarget, 'password'),
      remember,
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h1">{t('signIn.title')}</CardTitle>
        <CardDescription>{t('signIn.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <form ref={formRef} className="grid gap-4" noValidate onSubmit={handleSubmit}>
          <FormAlert error={errors.form} />
          <AuthField
            label={t('fields.email')}
            name="email"
            type="email"
            autoComplete="email"
            required
            error={errors.fields?.email}
          />
          <AuthField
            label={t('fields.password')}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            error={errors.fields?.password}
          />
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <label htmlFor={rememberId} className="flex min-h-11 items-center gap-3 text-small">
              <Checkbox
                id={rememberId}
                checked={remember}
                onChange={(event) => {
                  setRemember(event.target.checked);
                }}
              />
              {t('signIn.remember')}
            </label>
            <Link
              href="/forgot-password"
              className={cn(buttonVariants({ variant: 'link' }), 'px-0')}
            >
              {t('signIn.forgotPassword')}
            </Link>
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? t('signIn.pending') : t('signIn.submit')}
          </Button>
        </form>
        {googleStartUrl === undefined ? null : <GoogleSignInOption href={googleStartUrl} />}
        <p className="flex flex-wrap items-center justify-center gap-x-1 text-small text-muted-foreground">
          {t('signIn.noAccount')}{' '}
          <Link href="/register" className={cn(buttonVariants({ variant: 'link' }), 'px-0')}>
            {t('signIn.registerLink')}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
