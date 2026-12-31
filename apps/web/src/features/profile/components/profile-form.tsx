'use client';

import { Mail, ShieldCheck, ShieldOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { SubmitEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  FormControl,
  FormDescription,
  FormItem,
  FormLabel,
  FormMessage,
  FormSelect,
} from '@/components/ui/form';
import { InitialAvatar } from '@/components/ui/initial-avatar';
import { ListRow } from '@/components/ui/list-row';
import { FormAlert } from '@/features/auth/components/form-alert';
import { readField } from '@/features/auth/read-field';
import type { ProfileFormErrors } from '../profile-errors';
import { useFocusInvalid } from '../use-focus-invalid';
import { SavedNotice } from './saved-notice';

/** What the form holds, as typed; an empty text is a detail left out. */
export interface ProfileFormValues {
  displayName: string;
  phone: string;
  birthDate: string;
  country: string;
}

export interface CountryOption {
  code: string;
  name: string;
}

export interface ProfileFormProps {
  /** `null` when the user never set one: the field is then empty. */
  displayName: string | null;
  email: string;
  phone?: string | null | undefined;
  /** `YYYY-MM-DD`. */
  birthDate?: string | null | undefined;
  country?: string | null | undefined;
  countries?: readonly CountryOption[];
  twoFactorEnabled: boolean;
  pending: boolean;
  /** The last submit was saved. */
  saved: boolean;
  errors: ProfileFormErrors;
  /** The values as typed; the container validates them. */
  onSubmit: (values: ProfileFormValues) => void;
}

/** The editable personal details, the email (read-only, FR-03) and whether 2FA is on. */
export function ProfileForm({
  displayName,
  email,
  phone,
  birthDate,
  country,
  countries = [],
  twoFactorEnabled,
  pending,
  saved,
  errors,
  onSubmit,
}: ProfileFormProps) {
  const t = useTranslations('profile');
  const tErrors = useTranslations('profile.errors');
  const formRef = useFocusInvalid(errors);
  const nameError = errors.fields?.displayName;
  const phoneError = errors.fields?.phone;
  const birthDateError = errors.fields?.birthDate;
  const countryError = errors.fields?.country;

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    onSubmit({
      displayName: readField(form, 'displayName'),
      phone: readField(form, 'phone'),
      birthDate: readField(form, 'birthDate'),
      country: readField(form, 'country'),
    });
  }

  return (
    <Card>
      <CardHeader className="flex items-center gap-4">
        <InitialAvatar name={displayName} className="size-14" />
        <div className="grid min-w-0 gap-1">
          <CardTitle as="h2">{t('account.title')}</CardTitle>
          <CardDescription>{t('account.description')}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form ref={formRef} className="grid gap-4" noValidate onSubmit={handleSubmit}>
          <SavedNotice saved={saved} />
          <FormAlert error={errors.form} />
          <FormItem invalid={Boolean(nameError)} hasDescription>
            <FormLabel>{t('account.displayName')}</FormLabel>
            <FormControl name="displayName" autoComplete="name" defaultValue={displayName ?? ''} />
            <FormDescription>{t('account.displayNameHint')}</FormDescription>
            <FormMessage>{nameError ? tErrors(nameError) : null}</FormMessage>
          </FormItem>
          <FormItem invalid={Boolean(phoneError)} hasDescription>
            <FormLabel>{t('account.phone')}</FormLabel>
            <FormControl name="phone" type="tel" autoComplete="tel" defaultValue={phone ?? ''} />
            <FormDescription>{t('account.phoneHint')}</FormDescription>
            <FormMessage>{phoneError ? tErrors(phoneError) : null}</FormMessage>
          </FormItem>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormItem invalid={Boolean(birthDateError)} className="content-start">
              <FormLabel>{t('account.birthDate')}</FormLabel>
              <FormControl
                name="birthDate"
                type="date"
                autoComplete="bday"
                defaultValue={birthDate ?? ''}
              />
              <FormMessage>{birthDateError ? tErrors(birthDateError) : null}</FormMessage>
            </FormItem>
            <FormItem invalid={Boolean(countryError)} className="content-start">
              <FormLabel>{t('account.country')}</FormLabel>
              <FormSelect name="country" autoComplete="country" defaultValue={country ?? ''}>
                <option value="">{t('account.noCountry')}</option>
                {countries.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </FormSelect>
              <FormMessage>{countryError ? tErrors(countryError) : null}</FormMessage>
            </FormItem>
          </div>
          <div className="divide-y divide-border border-y">
            <ListRow
              leading={<Mail aria-hidden className="size-4 text-muted-foreground" />}
              title={t('account.email')}
              description={<span className="block break-all whitespace-normal">{email}</span>}
            />
            <ListRow
              leading={
                twoFactorEnabled ? (
                  <ShieldCheck aria-hidden className="size-4 text-success" />
                ) : (
                  <ShieldOff aria-hidden className="size-4 text-muted-foreground" />
                )
              }
              title={t('account.twoFactor')}
              trailing={
                <Badge variant={twoFactorEnabled ? 'success' : 'default'}>
                  {twoFactorEnabled ? t('account.twoFactorOn') : t('account.twoFactorOff')}
                </Badge>
              }
            />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? t('account.pending') : t('account.submit')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
