'use client';

import { parseAmountInput, type GroupSplitMode } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { FoldRow } from '@/components/ui/fold-row';
import { FormActions } from '@/components/ui/form';
import { heroAmountClass, heroFieldCardClass } from '@/components/ui/hero-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { SegmentedField } from '@/components/ui/segmented-field';
import { Select } from '@/components/ui/select';
import {
  CategoryChips,
  type CategoryChipOption,
} from '@/features/movements/components/category-chips';
import { MovementField } from '@/features/movements/components/movement-field';
import type { ApiFailure } from '@/lib/api-client';
import { formatWallClock } from '@/lib/wall-clock';
import { useVisibleErrors } from '@/lib/use-visible-errors';
import { GroupIssue } from '../../components/group-issue';
import {
  buildSplit,
  exactRemaining,
  percentageTotal,
  previewShares,
} from '../../split/split-request';
import { switchSplitMode } from '../../split/split-state';
import { EqualSplitFields } from './equal-split-fields';
import { ExactSplitFields } from './exact-split-fields';
import {
  eligibleAccounts,
  effectiveSplitState,
  type ExpenseFieldErrors,
  type ExpenseFieldName,
  type ExpenseFormValues,
} from './expense-request';
import { OwnCategoryField } from './own-category-field';
import { PayerAccountFields } from './payer-account-fields';
import { PercentageSplitFields } from './percentage-split-fields';
import { SplitModePicker } from './split-mode-picker';
import { SplitSummary } from './split-summary';

const CURRENCIES = ['ARS', 'USD'] as const;

/** The field whose message each value answers for. */
const FIELD_OF_VALUE: Record<keyof ExpenseFormValues, ExpenseFieldName> = {
  amount: 'amount',
  currency: 'currency',
  occurredAt: 'occurredAt',
  payerMemberId: 'payer',
  categoryId: 'category',
  description: 'description',
  payerAccountId: 'payerAccount',
  payerCategoryId: 'payerCategory',
  split: 'split',
};

const NO_MATCHES: ReadonlyMap<string, string> = new Map();

export interface ExpenseFormProps {
  members: readonly { id: string; name: string }[];
  /** The group's categories that can still be used. */
  categories: readonly CategoryChipOption[];
  /** The caller's accounts. */
  accounts: readonly { id: string; name: string; currency: string; archived: boolean }[];
  personalCategories: readonly CategoryChipOption[];
  /** The caller's category that matches each group category, by the group category's id. */
  personalCategoryOf?: ReadonlyMap<string, string>;
  currentMemberId: string | undefined;
  initialValues: ExpenseFormValues;
  /** Messages of the last refused submit, per field. */
  fieldErrors: ExpenseFieldErrors;
  /** Why the server refused the last submit; the entered values stay. */
  issue: ApiFailure | undefined;
  pending: boolean;
  onSubmit: (values: ExpenseFormValues) => void;
  /**
   * Edit mode: the currency and the payer cannot change, so they show as text and the payer
   * account fields are left out. Absent, the form is the creation form.
   */
  locked?: { payerName: string; /** An installment keeps its own amount. */ amountFixed?: boolean };
}

/** A value the person can see but not change (edit mode). */
function LockedValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-1 gap-1">
      <span className="text-small font-medium">{label}</span>
      <span>{value}</span>
    </div>
  );
}

function toCurrency(value: string): 'ARS' | 'USD' {
  return CURRENCIES.find((currency) => currency === value) ?? 'ARS';
}

/** The amount on the navy card, then what it was, who paid and when, and the split. */
export function ExpenseForm({
  members,
  categories,
  accounts,
  personalCategories,
  personalCategoryOf = NO_MATCHES,
  currentMemberId,
  initialValues,
  fieldErrors: submittedErrors,
  issue,
  pending,
  onSubmit,
  locked,
}: ExpenseFormProps) {
  const t = useTranslations('groups.expenses.form');
  const tEdit = useTranslations('groups.edit.expense');
  const tSplit = useTranslations('groups.split');
  const tAll = useTranslations();
  const categoryErrorId = useId();
  const locale = useLocale();
  const language = locale === 'en' ? 'en' : 'es';
  const [values, setValues] = useState(initialValues);
  // Once the caller picks their own category, the group's one no longer decides it.
  const [ownCategoryPicked, setOwnCategoryPicked] = useState(false);
  const [fieldErrors, clearError] = useVisibleErrors(submittedErrors);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (Object.keys(submittedErrors).length === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [submittedErrors]);

  const memberIds = members.map((member) => member.id);
  const currency = toCurrency(values.currency);
  const parsedAmount = parseAmountInput(values.amount, locale);
  const amount = parsedAmount !== null && parsedAmount > 0n ? parsedAmount : 0n;
  const effective = effectiveSplitState(values, memberIds, amount);
  const live = buildSplit(effective, amount, values.payerMemberId, locale);
  const blocked = amount > 0n && !live.ok;
  const memberErrors: Record<string, string> = {};
  let wholeError: string | undefined;
  if (!live.ok && amount > 0n) {
    for (const error of live.errors) {
      if (error.memberId !== null) memberErrors[error.memberId] = error.path;
      else if (live.difference === null) wholeError = error.path;
    }
  }

  const payerIsCaller =
    locked === undefined &&
    currentMemberId !== undefined &&
    values.payerMemberId === currentMemberId;
  const payerName = members.find((member) => member.id === values.payerMemberId)?.name;
  const usableAccounts = eligibleAccounts(accounts, values.currency);

  function update(patch: Partial<ExpenseFormValues>) {
    setValues((current) => ({ ...current, ...patch }));
    clearError(
      ...(Object.keys(patch) as (keyof ExpenseFormValues)[]).map((key) => FIELD_OF_VALUE[key]),
    );
  }

  function changeCurrency(next: string) {
    const stillUsable = eligibleAccounts(accounts, next).some(
      (a) => a.id === values.payerAccountId,
    );
    update({ currency: next, ...(stillUsable ? {} : { payerAccountId: '' }) });
  }

  function changeMode(mode: GroupSplitMode) {
    update({ split: switchSplitMode(values.split, mode) });
  }

  function toggleMember(memberId: string) {
    const selected = new Set(values.split.selectedMemberIds);
    if (selected.has(memberId)) selected.delete(memberId);
    else selected.add(memberId);
    update({
      split: { ...values.split, selectedMemberIds: memberIds.filter((id) => selected.has(id)) },
    });
  }

  function changeMemberValue(memberId: string, text: string) {
    update({ split: { ...values.split, values: { ...values.split.values, [memberId]: text } } });
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || blocked) return;
    onSubmit(values);
  }

  const submitKey = pending ? 'pending' : 'submit';
  const submitLabel = locked ? tEdit(submitKey) : t(submitKey);

  const shares =
    values.split.mode === 'equal' && amount > 0n
      ? previewShares(effective, amount, values.payerMemberId, locale)
      : null;
  const shareMap = shares === null ? null : new Map(shares.map((s) => [s.memberId, s.amount]));

  return (
    <form ref={formRef} noValidate onSubmit={handleSubmit} className="grid grid-cols-1 gap-5">
      {issue ? <GroupIssue failure={issue} /> : null}

      <fieldset className={heroFieldCardClass}>
        <legend className="sr-only">{t('steps.amount')}</legend>
        <MovementField label={t('fields.amount')} error={fieldErrors.amount} tone="hero">
          {(control) => (
            <MoneyInput
              className={heroAmountClass}
              placeholder="0"
              value={values.amount}
              readOnly={locked?.amountFixed === true}
              onChange={(event) => {
                update({ amount: event.currentTarget.value });
              }}
              {...control}
            />
          )}
        </MovementField>
        {locked?.amountFixed === true ? (
          <p className="text-caption text-hero-muted">{t('installmentAmount')}</p>
        ) : null}
        {locked ? (
          <LockedValue label={t('fields.currency')} value={values.currency} />
        ) : (
          <SegmentedField
            label={t('fields.currency')}
            tone="hero"
            name="currency"
            options={CURRENCIES.map((option) => ({ value: option, label: option }))}
            value={values.currency}
            onChange={changeCurrency}
            error={fieldErrors.currency ? tAll(fieldErrors.currency) : undefined}
          />
        )}
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-4">
        <legend className="sr-only">{t('steps.details')}</legend>
        <MovementField label={t('fields.description')} error={fieldErrors.description}>
          {(control) => (
            <Input
              autoComplete="off"
              value={values.description}
              onChange={(event) => {
                update({ description: event.currentTarget.value });
              }}
              {...control}
            />
          )}
        </MovementField>
        <div className="grid grid-cols-1 min-w-0 gap-2">
          {/* The group's categories as icon tiles, like every other category picker. */}
          <CategoryChips
            label={t('fields.category')}
            name="groupCategoryId"
            categories={categories}
            defaultValue=""
            value={values.categoryId}
            onChange={(id) => {
              update({
                categoryId: id,
                ...(ownCategoryPicked ? {} : { payerCategoryId: personalCategoryOf.get(id) ?? '' }),
              });
            }}
            invalid={Boolean(fieldErrors.category)}
            describedBy={fieldErrors.category ? `${categoryErrorId}-message` : undefined}
          />
          {fieldErrors.category ? (
            <p id={`${categoryErrorId}-message`} className="text-small text-destructive">
              {tAll(fieldErrors.category)}
            </p>
          ) : null}
        </div>
        {payerIsCaller && values.categoryId !== '' ? (
          <OwnCategoryField
            categories={personalCategories}
            categoryId={values.payerCategoryId}
            error={fieldErrors.payerCategory}
            onChange={(id) => {
              setOwnCategoryPicked(true);
              update({ payerCategoryId: id });
            }}
          />
        ) : null}
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-3">
        <legend className="sr-only">{t('steps.payer')}</legend>
        {locked ? (
          <LockedValue label={t('fields.payer')} value={locked.payerName} />
        ) : (
          <FoldRow
            label={t('fields.payer')}
            value={payerName ?? t('placeholders.payer')}
            forceOpen={payerName === undefined || Boolean(fieldErrors.payer)}
          >
            <MovementField label={t('fields.payer')} error={fieldErrors.payer}>
              {(control) => (
                <Select
                  value={values.payerMemberId}
                  onChange={(event) => {
                    update({ payerMemberId: event.currentTarget.value });
                  }}
                  {...control}
                >
                  <option value="">{t('placeholders.payer')}</option>
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </Select>
              )}
            </MovementField>
          </FoldRow>
        )}
        <FoldRow
          label={t('fields.date')}
          value={formatWallClock(values.occurredAt, locale)}
          forceOpen={Boolean(fieldErrors.occurredAt)}
        >
          <MovementField label={t('fields.date')} error={fieldErrors.occurredAt}>
            {(control) => (
              <Input
                type="datetime-local"
                value={values.occurredAt}
                onChange={(event) => {
                  update({ occurredAt: event.currentTarget.value });
                }}
                {...control}
              />
            )}
          </MovementField>
        </FoldRow>
        {payerIsCaller ? (
          <PayerAccountFields
            accounts={usableAccounts}
            accountId={values.payerAccountId}
            accountError={fieldErrors.payerAccount}
            onAccountChange={(id) => {
              update({ payerAccountId: id });
            }}
          />
        ) : null}
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-3 rounded-2xl border bg-card p-4">
        <legend className="sr-only">{tSplit('title')}</legend>
        <p aria-hidden className="text-small font-semibold">
          {tSplit('title')}
        </p>
        <SplitModePicker mode={values.split.mode} onChange={changeMode} />
        {values.split.mode === 'equal' ? (
          <EqualSplitFields
            members={members}
            selectedIds={values.split.selectedMemberIds}
            shares={shareMap}
            currency={currency}
            language={language}
            onToggle={toggleMember}
          />
        ) : values.split.mode === 'percentage' ? (
          <>
            <PercentageSplitFields
              members={members}
              values={values.split.values}
              errors={memberErrors}
              onChange={changeMemberValue}
            />
            <SplitSummary
              mode="percentage"
              difference={percentageTotal(effective)}
              currency={currency}
              language={language}
            />
          </>
        ) : (
          <>
            <ExactSplitFields
              members={members}
              values={values.split.values}
              errors={memberErrors}
              onChange={changeMemberValue}
            />
            {amount > 0n ? (
              <SplitSummary
                mode="exact"
                difference={exactRemaining(effective, amount, locale)}
                currency={currency}
                language={language}
              />
            ) : null}
          </>
        )}
        {wholeError ? (
          <p role="alert" className="text-small text-destructive">
            {tAll(wholeError)}
          </p>
        ) : null}
      </fieldset>

      <FormActions className="grid">
        <Button
          type="submit"
          size="lg"
          disabled={pending || blocked}
          className="h-14 text-body font-bold"
        >
          {submitLabel}
        </Button>
      </FormActions>
    </form>
  );
}
