'use client';

import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, type SubmitEvent } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { heroAmountClass, heroFieldCardClass } from '@/components/ui/hero-field';
import { FormScreen } from '@/components/ui/form-screen';
import { FormActions } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { SegmentedField } from '@/components/ui/segmented-field';
import { readField } from '@/features/auth/read-field';
import {
  CategoryChips,
  type CategoryChipOption,
} from '@/features/movements/components/category-chips';
import { MovementField } from '@/features/movements/components/movement-field';
import { WhenField } from '@/features/movements/components/when-field';
import { Link } from '@/i18n/navigation';
import type { CardExpenseFieldErrors, CardExpenseFormValues } from '../card-expense-request';

/** A full catalog path, plus the wait in seconds for the write limit message. */
export interface CardExpenseAlertMessage {
  path: string;
  seconds?: number;
}

export interface CardExpenseFormErrors {
  form?: CardExpenseAlertMessage;
  fields?: CardExpenseFieldErrors;
}

export type CardExpenseCategoryOption = CategoryChipOption;

export interface CardExpenseFormProps {
  cardId: string;
  /** The open expense categories, already labelled for the language. */
  categories: readonly CardExpenseCategoryOption[];
  defaultOccurredAt: string;
  pending: boolean;
  errors: CardExpenseFormErrors;
  onSubmit: (values: CardExpenseFormValues) => void;
}

const CURRENCIES = ['ARS', 'USD'] as const;

export function CardExpenseForm({
  cardId,
  categories,
  defaultOccurredAt,
  pending,
  errors,
  onSubmit,
}: CardExpenseFormProps) {
  const t = useTranslations('creditCards.expense');
  const tAll = useTranslations();
  const categoryErrorId = useId();
  const formRef = useRef<HTMLFormElement>(null);

  // After a failed submit, focus the first invalid field so its message is announced with it.
  useEffect(() => {
    if (!errors.fields) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    onSubmit({
      currency: readField(form, 'currency'),
      categoryId: readField(form, 'categoryId'),
      amount: readField(form, 'amount'),
      occurredAt: readField(form, 'occurredAt'),
      note: readField(form, 'note'),
    });
  }

  return (
    <FormScreen title={t('title')} description={t('description')}>
      <form ref={formRef} className="grid gap-4" noValidate onSubmit={handleSubmit}>
        {errors.form ? (
          <Alert variant="destructive">
            <CircleAlert aria-hidden />
            <AlertDescription>
              {tAll(errors.form.path, { seconds: errors.form.seconds ?? 0 })}
            </AlertDescription>
          </Alert>
        ) : null}
        <div className={heroFieldCardClass}>
          <MovementField label={t('fields.amount')} tone="hero" error={errors.fields?.amount}>
            {(control) => (
              <MoneyInput
                className={heroAmountClass}
                placeholder="0"
                name="amount"
                required
                {...control}
              />
            )}
          </MovementField>
          <SegmentedField
            label={t('fields.currency')}
            tone="hero"
            name="currency"
            defaultValue="ARS"
            options={CURRENCIES.map((currency) => ({ value: currency, label: currency }))}
            error={errors.fields?.currency ? tAll(errors.fields.currency) : undefined}
          />
        </div>
        <div className="grid min-w-0 gap-2">
          {/* The same icon grid as a personal expense: one way to pick a category everywhere. */}
          <CategoryChips
            label={t('fields.category')}
            categories={categories}
            defaultValue=""
            invalid={Boolean(errors.fields?.category)}
            describedBy={errors.fields?.category ? `${categoryErrorId}-message` : undefined}
          />
          {errors.fields?.category ? (
            <p id={`${categoryErrorId}-message`} className="text-small text-destructive">
              {tAll(errors.fields.category)}
            </p>
          ) : null}
        </div>
        <WhenField
          label={t('fields.occurredAt')}
          name="occurredAt"
          type="datetime-local"
          defaultValue={defaultOccurredAt}
          error={errors.fields?.occurredAt}
        />
        <MovementField label={t('fields.note')} error={errors.fields?.note}>
          {(control) => <Input name="note" type="text" autoComplete="off" {...control} />}
        </MovementField>
        <FormActions>
          <Button type="submit" disabled={pending}>
            {pending ? t('pending') : t('submit')}
          </Button>
          <Link href={`/cards/${cardId}`} className={buttonVariants({ variant: 'ghost' })}>
            {t('back')}
          </Link>
        </FormActions>
      </form>
    </FormScreen>
  );
}
