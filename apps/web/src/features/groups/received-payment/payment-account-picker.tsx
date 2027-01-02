'use client';

import type { AccountCurrency } from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { FormAlert } from '@/features/auth/components/form-alert';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import { Link } from '@/i18n/navigation';

export interface PaymentAccountPickerProps {
  /** The accounts the payment can enter; `undefined` while they load. */
  options: readonly { id: string; name: string }[] | undefined;
  optionsFailed: boolean;
  currency: AccountCurrency;
  /** The account it is in now, when it is in one. */
  current: string | null;
  pending: boolean;
  error: ErrorMessageKey | undefined;
  onRetryOptions: () => void;
  onSave: (accountId: string) => void;
  /** Takes the payment out of the account it is in. */
  onRemove: () => void;
  onCancel: () => void;
}

/** Which of the person's accounts a payment entered. Nothing is chosen for them. */
export function PaymentAccountPicker({
  options,
  optionsFailed,
  currency,
  current,
  pending,
  error,
  onRetryOptions,
  onSave,
  onRemove,
  onCancel,
}: PaymentAccountPickerProps) {
  const t = useTranslations('groups.receivedPayment');
  const tApp = useTranslations('app');
  const id = useId();
  const [value, setValue] = useState(current ?? '');
  const [missing, setMissing] = useState(false);

  if (optionsFailed) {
    return (
      <div className="grid grid-cols-1 gap-2">
        <p role="alert" className="text-small text-destructive">
          {t('accountsFailed')}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onRetryOptions}>
            {tApp('retry')}
          </Button>
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {t('cancel')}
          </Button>
        </div>
      </div>
    );
  }

  if (options !== undefined && options.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-2">
        <p role="status" className="text-small">
          {t('noAccounts', { currency })}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/accounts/new" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            {t('newAccount')}
          </Link>
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {t('cancel')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="grid grid-cols-1 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setMissing(value === '');
        if (value !== '') onSave(value);
      }}
    >
      <div className="grid grid-cols-1 gap-2">
        <Label htmlFor={id}>{t('field')}</Label>
        <Select
          id={id}
          autoFocus
          value={options === undefined ? '' : value}
          aria-busy={options === undefined}
          aria-invalid={missing}
          aria-describedby={missing ? `${id}-hint ${id}-error` : `${id}-hint`}
          onChange={(event) => {
            setMissing(false);
            setValue(event.currentTarget.value);
          }}
        >
          <option value="" disabled>
            {t(options === undefined ? 'accountsLoading' : 'placeholder')}
          </option>
          {(options ?? []).map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </Select>
        <p id={`${id}-hint`} className="text-small text-muted-foreground">
          {t('hint')}
        </p>
        {missing ? (
          <p id={`${id}-error`} role="alert" className="text-small text-destructive">
            {t('required')}
          </p>
        ) : null}
      </div>
      <FormAlert error={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending || options === undefined}>
          {t(pending ? 'saving' : 'save')}
        </Button>
        {current === null ? null : (
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onRemove}>
            {t('remove')}
          </Button>
        )}
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
