'use client';

import {
  formatMoney,
  CREATABLE_MOVEMENT_TYPES,
  parseAmountInput,
  type CreatableMovementType,
  type RateType,
} from '@pesly/shared';
import { ChevronDown, CircleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type ReactNode,
  type SubmitEvent,
} from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { FoldRow } from '@/components/ui/fold-row';
import { FormActions } from '@/components/ui/form';
import { heroAmountClass, heroFieldCardClass } from '@/components/ui/hero-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { PageHeader } from '@/components/ui/page-header';
import { formatWallClock } from '@/lib/wall-clock';
import { useVisibleErrors } from '@/lib/use-visible-errors';
import { cn } from '@/lib/utils';
import { useCompactViewport } from '@/lib/use-compact-viewport';
import { FormAlert } from '@/features/auth/components/form-alert';
import { readField } from '@/features/auth/read-field';
import { Link } from '@/i18n/navigation';
import { applyKey, writeLikeTyping } from '../keypad-input';
import type { ImpliedRatePreview, ImpliedRatePreviewInput } from '../implied-rate-preview';
import type { MovementFieldMessage, MovementFormErrors } from '../movement-form-errors';
import { AccountPicker } from './account-picker';
import { CategoryChips } from './category-chips';
import { DayShortcuts, previousDay } from './day-shortcuts';
import { MovementField } from './movement-field';
import { NumericKeypad } from './numeric-keypad';
import { RateField } from './rate-field';
import { TypePills } from './type-pills';

/** What the user typed or picked, untouched: the container parses and validates it. */
export interface MovementFormValues {
  type: string;
  accountId: string;
  categoryId: string;
  amount: string;
  /** `YYYY-MM-DDTHH:mm`, the wall-clock time in the user's time zone. */
  occurredAt: string;
  rate: string;
  /** `true` once the user typed in the rate field, even if the text ended up the same. */
  rateEdited: boolean;
  note: string;
  /** Only present for a transfer or an exchange. */
  destinationAccountId?: string;
  /** Only present for an exchange: the amount that enters the destination account. */
  destinationAmount?: string;
  /** The chosen tags, as the tag field spelled them; only for an expense or income, empty when none. */
  tags?: string[];
}

/** The values an edit starts from: what the form shows before the user touches anything. */
export type MovementFormInitialValues = Omit<MovementFormValues, 'rateEdited'>;

/** What the tag slot receives: the form owns the chosen tags, the slot renders the field. */
export interface TagFieldControl {
  value: string[];
  onChange: (value: string[]) => void;
  error: MovementFieldMessage | undefined;
}

export interface MovementAccountOption {
  id: string;
  name: string;
  currency: string;
}

export interface MovementCategoryOption {
  id: string;
  kind: CreatableMovementType;
  label: string;
  /** Present when known: the picker groups subcategories under their parent's tile. */
  parentId?: string | null;
  icon?: string;
  color?: string;
}

export interface MovementFormProps {
  accounts: readonly MovementAccountOption[];
  /** Usable (non-archived) categories of both types; the form shows the ones of the chosen type. */
  categories: readonly MovementCategoryOption[];
  defaultOccurredAt: string;
  defaultRate: string;
  rateType: RateType | undefined;
  rateAgeHours: number | undefined;
  pending: boolean;
  errors: MovementFormErrors;
  /** Display-only implied rate of an exchange for what is typed so far, computed by the container. */
  previewRate?: (input: ImpliedRatePreviewInput) => ImpliedRatePreview;
  /** Renders the tag field; the screen's container supplies it so the form stays presentational. */
  renderTagField?: (control: TagFieldControl) => ReactNode;
  /** `edit` fills the form from `initialValues`, locks the type and keeps the stored rate until edited. */
  mode?: 'create' | 'edit';
  /** The type a new movement opens on, e.g. from a quick action; edit mode keeps the stored type. */
  initialType?: CreatableMovementType;
  initialValues?: MovementFormInitialValues;
  /** The account a new movement starts on (the last one used); ignored when `initialValues` is set. */
  defaultAccountId?: string | undefined;
  /**
   * Amount, account and date show as read-only text (an adopted group movement); their stored
   * values still travel with the submit through hidden fields. Needs `initialValues`.
   */
  lockedFields?: boolean;
  /** A notice above the fields, e.g. the group expense the movement belongs to. */
  groupNotice?: ReactNode;
  onSubmit: (values: MovementFormValues) => void;
}

function toMovementType(value: string): CreatableMovementType {
  return CREATABLE_MOVEMENT_TYPES.find((type) => type === value) ?? 'expense';
}

export function MovementForm({
  accounts,
  categories,
  defaultOccurredAt,
  defaultRate,
  rateType,
  rateAgeHours,
  pending,
  errors,
  previewRate,
  renderTagField,
  mode = 'create',
  initialType,
  initialValues,
  defaultAccountId,
  lockedFields = false,
  groupNotice,
  onSubmit,
}: MovementFormProps) {
  const t = useTranslations('movements');
  const tAll = useTranslations();
  const categoryId = useId();
  const locale = useLocale();
  const compact = useCompactViewport();
  const formRef = useRef<HTMLFormElement>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const destinationAmountRef = useRef<HTMLInputElement>(null);
  const occurredAtRef = useRef<HTMLInputElement>(null);
  const [occurredAt, setOccurredAt] = useState(initialValues?.occurredAt ?? defaultOccurredAt);
  // The keypad types into the amount that was touched last; the first one until another is.
  const activeAmountRef = useRef<'amount' | 'destinationAmount'>('amount');
  const [type, setType] = useState<CreatableMovementType>(
    toMovementType(initialValues?.type ?? initialType ?? 'expense'),
  );
  const [rateEdited, setRateEdited] = useState(false);
  const startAccountId =
    initialValues?.accountId ??
    (accounts.some((account) => account.id === defaultAccountId) ? defaultAccountId : undefined) ??
    '';
  const [sourceId, setSourceId] = useState(startAccountId);
  const [destinationId, setDestinationId] = useState(initialValues?.destinationAccountId ?? '');
  const [amount, setAmount] = useState(initialValues?.amount ?? '');
  const [destinationAmount, setDestinationAmount] = useState(
    initialValues?.destinationAmount ?? '',
  );
  const categorized = type === 'expense' || type === 'income';
  const source = accounts.find((account) => account.id === sourceId);
  const destinations = destinationsFor(type, source, accounts);
  const showDestinationHint =
    !categorized &&
    (source === undefined ? !hasDestinationPair(type, accounts) : destinations.length === 0);
  const locked = lockedFields && initialValues !== undefined && type === 'expense';
  // The form carries the amount as locale text; the locked view shows it as money in the account currency.
  const lockedMinor = locked ? parseAmountInput(initialValues.amount, locale) : null;
  const lockedAmountText =
    lockedMinor === null || source === undefined
      ? (initialValues?.amount ?? '')
      : formatMoney(lockedMinor, source.currency, locale === 'en' ? 'en' : 'es');
  const [tags, setTags] = useState<string[]>(initialValues?.tags ?? []);
  // The system keyboard is up while another field is typed in, so the keypad leaves the room to it
  // until an amount is touched again. Coming back on any other focus change would move the page
  // under a finger already pressing a button, and that tap would do nothing.
  const [typingElsewhere, setTypingElsewhere] = useState(false);
  // A missing or old stored rate must be seen: the section stays open while it is the case.
  const rateNeedsAttention =
    categorized && mode === 'create' && (defaultRate === '' || rateAgeHours !== undefined);
  const [detailsOpen, setDetailsOpen] = useState(
    mode === 'edit' || Boolean(initialValues?.note) || (initialValues?.tags?.length ?? 0) > 0,
  );

  const [fieldErrors, clearError] = useVisibleErrors(errors.fields);

  // After a failed submit, focus the first invalid field so its message is announced with it; a
  // folded field is unfolded first so the focus can reach it.
  useEffect(() => {
    if (!errors.fields) return;
    if (detailsRef.current && (errors.fields.rate ?? errors.fields.note ?? errors.fields.tags)) {
      detailsRef.current.open = true;
      setDetailsOpen(true);
    }
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  function whenText(value: string): string {
    const day = value.slice(0, 10);
    const today = defaultOccurredAt.slice(0, 10);
    const name = day === today ? 'today' : day === previousDay(today) ? 'yesterday' : undefined;
    return name === undefined
      ? formatWallClock(value, locale)
      : `${t(`form.dayShortcuts.${name}`)}, ${value.slice(11, 16)}`;
  }

  function pressKey(key: string) {
    const input =
      activeAmountRef.current === 'destinationAmount' && type === 'exchange'
        ? destinationAmountRef.current
        : amountRef.current;
    if (input === null) return;
    writeLikeTyping(input, applyKey(input.value, key, locale === 'en' ? '.' : ','));
  }

  function handleTypeChange(next: CreatableMovementType) {
    setType(next);
    setDestinationId('');
    // The rate field is unmounted for a transfer or an exchange, so its edit flag must not outlive it.
    if (next !== 'expense' && next !== 'income') setRateEdited(false);
  }

  function handleFocus(event: FocusEvent<HTMLFormElement>) {
    if (isTextEntry(event.target)) setTypingElsewhere(true);
    else if (isAmount(event.target)) setTypingElsewhere(false);
  }

  function handleSourceChange(event: ChangeEvent<HTMLSelectElement>) {
    setSourceId(event.currentTarget.value);
    clearError('account', 'destinationAccount');
    setDestinationId('');
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    onSubmit({
      type,
      accountId: readField(form, 'accountId'),
      categoryId: readField(form, 'categoryId'),
      amount: readField(form, 'amount'),
      occurredAt: readField(form, 'occurredAt'),
      rate: readField(form, 'rate'),
      rateEdited,
      note: readField(form, 'note'),
      ...(categorized ? {} : { destinationAccountId: readField(form, 'destinationAccountId') }),
      ...(type === 'exchange' ? { destinationAmount: readField(form, 'destinationAmount') } : {}),
      ...(categorized ? { tags } : {}),
    });
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <PageHeader title={t(mode === 'edit' ? 'edit.title' : 'new.title')} />
      <form
        ref={formRef}
        className="grid min-w-0 gap-4 desk:grid-cols-2 desk:items-start desk:gap-5"
        noValidate
        onSubmit={handleSubmit}
        onFocus={handleFocus}
      >
        {/* The columns are only for a wide screen: on a phone the action row must be a child of the
            form itself, or it could not stay docked past the end of its own column. */}
        <div className="contents min-w-0 gap-4 desk:col-span-2 desk:grid desk:empty:hidden">
          {groupNotice}
          <FormAlert error={errors.form} />
          <RateLimitAlert rateLimit={errors.rateLimit} />
        </div>
        <div className="contents min-w-0 gap-4 desk:grid">
          <div className={heroFieldCardClass}>
            <TypePills value={type} disabled={mode === 'edit'} onChange={handleTypeChange} />
            {locked ? (
              <LockedValue
                label={t('fields.amount')}
                name="amount"
                value={initialValues.amount}
                text={lockedAmountText}
                large
              />
            ) : (
              <MovementField
                label={type === 'exchange' ? t('fields.amountOut') : t('fields.amount')}
                error={fieldErrors.amount}
                tone="hero"
              >
                {(control) => (
                  <MoneyInput
                    ref={amountRef}
                    name="amount"
                    defaultValue={initialValues?.amount}
                    required
                    keyboard={compact ? 'none' : 'default'}
                    className={heroAmountClass}
                    placeholder="0"
                    onFocus={() => {
                      activeAmountRef.current = 'amount';
                    }}
                    onChange={(event) => {
                      setAmount(event.currentTarget.value);
                      clearError('amount');
                    }}
                    {...control}
                  />
                )}
              </MovementField>
            )}
            {type === 'exchange' ? (
              <>
                <MovementField
                  label={t('fields.amountIn')}
                  error={fieldErrors.destinationAmount}
                  tone="hero"
                >
                  {(control) => (
                    <MoneyInput
                      ref={destinationAmountRef}
                      name="destinationAmount"
                      defaultValue={initialValues?.destinationAmount}
                      required
                      keyboard={compact ? 'none' : 'default'}
                      className={heroAmountClass}
                      placeholder="0"
                      onFocus={() => {
                        activeAmountRef.current = 'destinationAmount';
                      }}
                      onChange={(event) => {
                        setDestinationAmount(event.currentTarget.value);
                        clearError('destinationAmount');
                      }}
                      {...control}
                    />
                  )}
                </MovementField>
                {previewRate === undefined ? null : (
                  <ImpliedRateLine
                    preview={previewRate({
                      accountId: sourceId,
                      destinationAccountId: destinationId,
                      amount,
                      destinationAmount,
                    })}
                  />
                )}
              </>
            ) : null}
          </div>
          {categorized ? (
            <div className="grid min-w-0 gap-2">
              {/* Keyed by type so the picked category resets when the type changes. */}
              <CategoryChips
                key={type}
                label={t('fields.category')}
                categories={categories.filter((category) => category.kind === type)}
                defaultValue={initialValues?.categoryId ?? ''}
                onChange={() => {
                  clearError('category');
                }}
                invalid={Boolean(fieldErrors.category)}
                describedBy={fieldErrors.category ? `${categoryId}-message` : undefined}
              />
              {fieldErrors.category ? (
                <p id={`${categoryId}-message`} className="text-small text-destructive">
                  {tAll(fieldErrors.category)}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="contents min-w-0 gap-4 desk:grid desk:rounded-card desk:bg-card desk:p-5">
          {locked ? (
            <LockedValue
              label={t('fields.account')}
              name="accountId"
              value={initialValues.accountId}
              text={source === undefined ? '' : `${source.name} (${source.currency})`}
            />
          ) : (
            <MovementField label={t('fields.account')} error={fieldErrors.account}>
              {(control) => (
                <AccountPicker
                  id={control.id}
                  caption={t(type === 'income' ? 'fields.accountInto' : 'fields.accountFrom')}
                  name="accountId"
                  picked={source}
                  defaultValue={startAccountId}
                  invalid={control['aria-invalid']}
                  describedBy={control['aria-describedby']}
                  onChange={handleSourceChange}
                >
                  <option value="">{t('fields.accountPlaceholder')}</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {`${account.name} (${account.currency})`}
                    </option>
                  ))}
                </AccountPicker>
              )}
            </MovementField>
          )}
          {categorized ? null : (
            <MovementField
              label={t('fields.destinationAccount')}
              hint={
                showDestinationHint
                  ? t(
                      type === 'transfer'
                        ? 'fields.destinationHintTransfer'
                        : 'fields.destinationHintExchange',
                    )
                  : undefined
              }
              error={fieldErrors.destinationAccount}
            >
              {(control) => (
                // Keyed by type and source so the picked destination resets when either changes.
                <AccountPicker
                  key={`${type}:${sourceId}`}
                  id={control.id}
                  caption={t('fields.accountInto')}
                  name="destinationAccountId"
                  picked={destinations.find((account) => account.id === destinationId)}
                  placeholder={t('fields.destinationAccountPlaceholder')}
                  // The stored destination only fits the stored source; another source starts empty.
                  defaultValue={
                    sourceId === initialValues?.accountId
                      ? (initialValues.destinationAccountId ?? '')
                      : ''
                  }
                  onChange={(event) => {
                    setDestinationId(event.currentTarget.value);
                    clearError('destinationAccount');
                  }}
                  invalid={control['aria-invalid']}
                  describedBy={control['aria-describedby']}
                >
                  <option value="">{t('fields.destinationAccountPlaceholder')}</option>
                  {destinations.map((account) => (
                    <option key={account.id} value={account.id}>
                      {`${account.name} (${account.currency})`}
                    </option>
                  ))}
                </AccountPicker>
              )}
            </MovementField>
          )}
          {locked ? (
            <LockedValue
              label={t('fields.occurredAt')}
              name="occurredAt"
              value={initialValues.occurredAt}
              text={formatWallClock(initialValues.occurredAt, locale)}
            />
          ) : (
            <FoldRow
              label={t('fields.when')}
              value={whenText(occurredAt)}
              forceOpen={Boolean(fieldErrors.occurredAt)}
            >
              <MovementField label={t('fields.occurredAt')} error={fieldErrors.occurredAt}>
                {(control) => (
                  <>
                    <DayShortcuts
                      today={defaultOccurredAt}
                      value={occurredAt}
                      onPick={(next) => {
                        setOccurredAt(next);
                        clearError('occurredAt');
                        if (occurredAtRef.current) occurredAtRef.current.value = next;
                      }}
                    />
                    <Input
                      ref={occurredAtRef}
                      name="occurredAt"
                      type="datetime-local"
                      defaultValue={initialValues?.occurredAt ?? defaultOccurredAt}
                      onChange={(event) => {
                        setOccurredAt(event.currentTarget.value);
                        clearError('occurredAt');
                      }}
                      required
                      {...control}
                    />
                  </>
                )}
              </MovementField>
            </FoldRow>
          )}
          {/* What most entries never need: folded away, and opened when it holds a value or an error. */}
          <details
            ref={detailsRef}
            open={detailsOpen || rateNeedsAttention}
            onToggle={(event) => {
              setDetailsOpen(event.currentTarget.open);
            }}
            className="group min-w-0 rounded-xl border"
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-small font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <span className="grid gap-0.5">
                {t('form.moreDetails')}
                <span className="text-caption font-normal text-muted-foreground">
                  {t(categorized ? 'form.moreDetailsHint' : 'form.moreDetailsHintNote')}
                </span>
              </span>
              <ChevronDown
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
              />
            </summary>
            <div className="grid min-w-0 gap-4 px-3 pb-3">
              {categorized ? (
                <RateField
                  defaultValue={initialValues?.rate ?? defaultRate}
                  kept={mode === 'edit'}
                  rateType={rateType}
                  ageHours={rateAgeHours}
                  error={fieldErrors.rate}
                  onEdited={() => {
                    setRateEdited(true);
                    clearError('rate');
                  }}
                />
              ) : null}
              <MovementField label={t('fields.note')} error={fieldErrors.note}>
                {(control) => (
                  <Input
                    name="note"
                    type="text"
                    autoComplete="off"
                    defaultValue={initialValues?.note}
                    onChange={() => {
                      clearError('note');
                    }}
                    {...control}
                  />
                )}
              </MovementField>
              {categorized
                ? renderTagField?.({
                    value: tags,
                    onChange: (next) => {
                      setTags(next);
                      clearError('tags');
                    },
                    error: fieldErrors.tags,
                  })
                : null}
            </div>
          </details>
          {/* The keys sit with the submit button, so both stay in reach on a phone without a scroll. */}
          <FormActions className="grid">
            {locked || typingElsewhere ? null : <NumericKeypad onKey={pressKey} />}
            <Button type="submit" size="lg" disabled={pending} className="h-14 text-body font-bold">
              {pending ? t('form.pending') : t(mode === 'edit' ? 'form.save' : 'form.submit')}
            </Button>
          </FormActions>
          <Link href="/movements" className={buttonVariants({ variant: 'ghost' })}>
            {t('form.back')}
          </Link>
        </div>
      </form>
    </div>
  );
}

function isAmount(element: Element): boolean {
  return (
    element instanceof HTMLInputElement &&
    (element.name === 'amount' || element.name === 'destinationAmount')
  );
}

/** Whether focusing `element` raises the system keyboard; the amounts are typed on the keypad. */
function isTextEntry(element: Element): boolean {
  if (element instanceof HTMLTextAreaElement) return true;
  if (!(element instanceof HTMLInputElement)) return false;
  if (isAmount(element)) return false;
  return !['radio', 'checkbox', 'button', 'submit', 'hidden'].includes(element.type);
}

/** The destinations a source allows: another account of the same currency, or of the other one. */
function destinationsFor(
  type: CreatableMovementType,
  source: MovementAccountOption | undefined,
  accounts: readonly MovementAccountOption[],
): MovementAccountOption[] {
  if (source === undefined || (type !== 'transfer' && type !== 'exchange')) return [];
  return accounts.filter(
    (account) =>
      account.id !== source.id &&
      (type === 'transfer'
        ? account.currency === source.currency
        : account.currency !== source.currency),
  );
}

/** Whether any account can be the source of a movement that has a destination. */
function hasDestinationPair(
  type: CreatableMovementType,
  accounts: readonly MovementAccountOption[],
): boolean {
  return accounts.some((account) => destinationsFor(type, account, accounts).length > 0);
}

/** A locked field: read-only text for the person, the stored value in a hidden field for the submit. */
function LockedValue({
  label,
  name,
  value,
  text,
  large = false,
}: {
  label: string;
  name: string;
  value: string;
  text: string;
  large?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-1">
      <span className="text-small font-medium">{label}</span>
      <p
        className={cn(
          'min-w-0 break-words',
          large ? 'text-center text-title font-bold' : 'text-muted-foreground',
        )}
      >
        {text}
      </p>
      <input type="hidden" name={name} value={value} readOnly />
    </div>
  );
}

function ImpliedRateLine({ preview }: { preview: ImpliedRatePreview }) {
  const t = useTranslations('movements.exchange');
  return (
    <p role="status" className="text-center text-small text-hero-muted">
      {preview.kind === 'rate'
        ? t('impliedRate', { rate: preview.text })
        : preview.kind === 'empty'
          ? t('impliedRateEmpty')
          : t('impliedRateOutOfRange')}
    </p>
  );
}

function RateLimitAlert({ rateLimit }: { rateLimit: MovementFormErrors['rateLimit'] }) {
  const t = useTranslations('movements.errors');
  if (!rateLimit) return null;
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden />
      <AlertDescription>
        {rateLimit.seconds === undefined
          ? t('rateLimitedGeneric')
          : t('rateLimited', { seconds: rateLimit.seconds })}
      </AlertDescription>
    </Alert>
  );
}
