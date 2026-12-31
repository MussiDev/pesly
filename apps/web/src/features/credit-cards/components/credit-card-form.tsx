'use client';

import { CARD_NAME_MAX_LENGTH, CARD_REMINDER_DAYS_DEFAULT } from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  FormControl,
  FormDescription,
  FormItem,
  FormLabel,
  FormMessage,
  FormActions,
} from '@/components/ui/form';
import { Select } from '@/components/ui/select';
import { MovementField } from '@/features/movements/components/movement-field';
import { Link } from '@/i18n/navigation';
import { NO_PLASTIC, type CardPlasticValues } from '../card-plastic';
import { CardPlasticFields } from './card-plastic-fields';
import type { CardFieldMessage, CardFormErrors } from '../credit-card-form-errors';

export interface CreditCardFormValues {
  name: string;
  closingDay: string;
  dueDay: string;
  reminderDays: string;
  /** The account each currency is debited from on the due date; empty for none. */
  debitArs: string;
  debitUsd: string;
  plastic: CardPlasticValues;
}

/** Days before the due date the reminder is sent unless the user changes it. */
const DEFAULT_REMINDER_DAYS = String(CARD_REMINDER_DAYS_DEFAULT);

interface CreditCardFormProps {
  pending: boolean;
  errors: CardFormErrors;
  /** The accounts that can pay the card; a currency with none offers no choice. */
  debitOptions: Record<'ARS' | 'USD', readonly { id: string; label: string }[]>;
  onSubmit: (values: CreditCardFormValues) => void;
}

/** Name and default days of a new card; the container validates and sends it. */
export function CreditCardForm({ pending, errors, debitOptions, onSubmit }: CreditCardFormProps) {
  const t = useTranslations();
  const [values, setValues] = useState<CreditCardFormValues>({
    name: '',
    closingDay: '',
    dueDay: '',
    reminderDays: DEFAULT_REMINDER_DAYS,
    debitArs: '',
    debitUsd: '',
    plastic: NO_PLASTIC,
  });
  const formRef = useRef<HTMLFormElement>(null);

  // After a failed submit, focus the first invalid field so its message is announced.
  useEffect(() => {
    if (!errors.fields && !errors.plastic) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const message = (key: CardFieldMessage | undefined) =>
    key ? t(key, { max: CARD_NAME_MAX_LENGTH }) : undefined;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(values);
  }

  const field = (name: Exclude<keyof CreditCardFormValues, 'plastic'>) => ({
    value: values[name],
    onChange: (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [name]: event.target.value }));
    },
  });

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="grid gap-5">
      <h1 className="text-title">{t('creditCards.form.title')}</h1>
      {errors.form ? (
        <Alert variant="destructive">
          <AlertDescription>{t(`errors.${errors.form}`)}</AlertDescription>
        </Alert>
      ) : null}
      <FormItem invalid={Boolean(errors.fields?.name)} hasDescription>
        <FormLabel>{t('creditCards.form.name')}</FormLabel>
        <FormControl autoComplete="off" maxLength={CARD_NAME_MAX_LENGTH * 2} {...field('name')} />
        <FormDescription>{t('creditCards.form.nameHint')}</FormDescription>
        <FormMessage>{message(errors.fields?.name)}</FormMessage>
      </FormItem>
      <CardPlasticFields
        initial={NO_PLASTIC}
        errors={errors.plastic ?? {}}
        onChange={(change) => {
          setValues((current) => ({ ...current, plastic: { ...current.plastic, ...change } }));
        }}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <FormItem invalid={Boolean(errors.fields?.closingDay)} hasDescription>
          <FormLabel>{t('creditCards.form.closingDay')}</FormLabel>
          <FormControl type="text" inputMode="numeric" pattern="[0-9]*" {...field('closingDay')} />
          <FormDescription>{t('creditCards.form.dayHint')}</FormDescription>
          <FormMessage>{message(errors.fields?.closingDay)}</FormMessage>
        </FormItem>
        <FormItem invalid={Boolean(errors.fields?.dueDay)} hasDescription>
          <FormLabel>{t('creditCards.form.dueDay')}</FormLabel>
          <FormControl type="text" inputMode="numeric" pattern="[0-9]*" {...field('dueDay')} />
          <FormDescription>{t('creditCards.form.dayHint')}</FormDescription>
          <FormMessage>{message(errors.fields?.dueDay)}</FormMessage>
        </FormItem>
      </div>
      <FormItem invalid={Boolean(errors.fields?.reminderDays)} hasDescription>
        <FormLabel>{t('creditCards.form.reminderDays')}</FormLabel>
        <FormControl type="text" inputMode="numeric" pattern="[0-9]*" {...field('reminderDays')} />
        <FormDescription>{t('creditCards.form.reminderDaysHint')}</FormDescription>
        <FormMessage>{message(errors.fields?.reminderDays)}</FormMessage>
      </FormItem>
      {debitOptions.ARS.length > 0 || debitOptions.USD.length > 0 ? (
        <fieldset className="grid gap-3">
          <legend className="text-body font-semibold">{t('creditCards.detail.debitTitle')}</legend>
          <p className="text-small text-muted-foreground">{t('creditCards.form.debitHint')}</p>
          {(['ARS', 'USD'] as const).map((currency) =>
            debitOptions[currency].length === 0 ? null : (
              <MovementField
                key={currency}
                label={t(`creditCards.detail.debit${currency === 'ARS' ? 'Ars' : 'Usd'}`)}
                error={undefined}
              >
                {(control) => (
                  <Select {...field(currency === 'ARS' ? 'debitArs' : 'debitUsd')} {...control}>
                    <option value="">{t('creditCards.detail.debitNone')}</option>
                    {debitOptions[currency].map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                )}
              </MovementField>
            ),
          )}
        </fieldset>
      ) : null}
      <FormActions>
        <Button type="submit" disabled={pending}>
          {pending ? t('creditCards.form.pending') : t('creditCards.form.submit')}
        </Button>
        <Link href="/cards" className={buttonVariants({ variant: 'ghost' })}>
          {t('creditCards.form.cancel')}
        </Link>
      </FormActions>
    </form>
  );
}
