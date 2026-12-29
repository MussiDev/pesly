'use client';

import {
  ACCOUNT_CURRENCIES,
  ACCOUNT_TYPES,
  defaultIncludeInAvailable,
  type AccountType,
} from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { useId, useState, type ChangeEvent, type SubmitEvent } from 'react';
import { FormActions } from '@/components/ui/form';
import { Button, buttonVariants } from '@/components/ui/button';
import { heroAmountClass, heroFieldCardClass } from '@/components/ui/hero-field';
import { FormScreen } from '@/components/ui/form-screen';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { SegmentedField } from '@/components/ui/segmented-field';
import { FormAlert } from '@/features/auth/components/form-alert';
import { readField } from '@/features/auth/read-field';
import { Link } from '@/i18n/navigation';
import type { AccountFormErrors } from '../account-form-errors';
import { useFocusFirstInvalid } from '../use-focus-first-invalid';
import { AccountField } from './account-field';

/** What the user typed or picked, untouched: the container parses and validates it. */
export interface AccountFormValues {
  name: string;
  type: string;
  currency: string;
  openingBalance: string;
  /** `undefined` for a credit card, which has no such setting. */
  includeInAvailable: boolean | undefined;
}

export interface AccountFormProps {
  pending: boolean;
  errors: AccountFormErrors;
  onSubmit: (values: AccountFormValues) => void;
}

function toAccountType(value: string): AccountType | undefined {
  return ACCOUNT_TYPES.find((type) => type === value);
}

export function AccountForm({ pending, errors, onSubmit }: AccountFormProps) {
  const t = useTranslations('accounts');
  const tAll = useTranslations();
  const formRef = useFocusFirstInvalid(errors);
  const settingId = useId();
  const [type, setType] = useState<AccountType | undefined>();
  const [include, setInclude] = useState(false);
  // Until the user touches the checkbox it follows the default of the chosen type.
  const [touched, setTouched] = useState(false);
  const hasSetting = type !== undefined && type !== 'credit_card';

  function handleTypeChange(event: ChangeEvent<HTMLSelectElement>) {
    const next = toAccountType(event.currentTarget.value);
    setType(next);
    if (next !== undefined && !touched) setInclude(defaultIncludeInAvailable(next));
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    onSubmit({
      name: readField(form, 'name'),
      type: readField(form, 'type'),
      currency: readField(form, 'currency'),
      openingBalance: readField(form, 'openingBalance'),
      includeInAvailable: hasSetting ? include : undefined,
    });
  }

  return (
    <FormScreen title={t('new.title')} description={t('new.description')}>
      <form ref={formRef} className="grid gap-4" noValidate onSubmit={handleSubmit}>
        <FormAlert error={errors.form} />
        <AccountField label={t('fields.name')} error={errors.fields?.name}>
          {(control) => <Input name="name" type="text" autoComplete="off" required {...control} />}
        </AccountField>
        <AccountField label={t('fields.type')} error={errors.fields?.type}>
          {(control) => (
            <Select name="type" defaultValue="" required {...control} onChange={handleTypeChange}>
              <option value="">{t('fields.typePlaceholder')}</option>
              {ACCOUNT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`types.${type}`)}
                </option>
              ))}
            </Select>
          )}
        </AccountField>
        <div className={heroFieldCardClass}>
          <AccountField
            label={t('fields.openingBalance')}
            tone="hero"
            hint={t('fields.openingBalanceHint')}
            error={errors.fields?.openingBalance}
            max={errors.openingBalanceLimit}
          >
            {(control) => (
              <MoneyInput
                className={heroAmountClass}
                placeholder="0"
                name="openingBalance"
                allowNegative
                defaultValue="0"
                {...control}
              />
            )}
          </AccountField>
          <SegmentedField
            label={t('fields.currency')}
            tone="hero"
            name="currency"
            defaultValue="ARS"
            options={ACCOUNT_CURRENCIES.map((currency) => ({ value: currency, label: currency }))}
            error={errors.fields?.currency ? tAll(errors.fields.currency) : undefined}
          />
        </div>
        {hasSetting ? (
          <div className="flex items-center gap-2">
            <Checkbox
              id={settingId}
              checked={include}
              onChange={(event) => {
                setTouched(true);
                setInclude(event.currentTarget.checked);
              }}
            />
            <Label htmlFor={settingId}>{t('fields.includeInAvailable')}</Label>
          </div>
        ) : null}
        <FormActions>
          <Button type="submit" disabled={pending}>
            {pending ? t('form.pending') : t('form.submit')}
          </Button>
          <Link href="/accounts" className={buttonVariants({ variant: 'ghost' })}>
            {t('form.back')}
          </Link>
        </FormActions>
      </form>
    </FormScreen>
  );
}
