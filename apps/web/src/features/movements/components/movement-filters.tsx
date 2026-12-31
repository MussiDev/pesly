'use client';

import { CREATABLE_MOVEMENT_TYPES, movementFilterShape } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode, type Ref } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { useCompactViewport } from '@/lib/use-compact-viewport';
import type { MovementFilterValues } from '../movement-filters-state';

export interface FilterAccountOption {
  id: string;
  label: string;
}

export interface FilterCategoryOption {
  id: string;
  label: string;
  /** A subcategory: shown indented under its parent, which comes right before it. */
  indent: boolean;
}

/** What the tag slot receives: the bar keeps one tag, so the box holds zero or one chip. */
export interface FilterTagFieldControl {
  value: readonly string[];
  onChange: (value: string[]) => void;
}

export interface MovementFiltersProps {
  filters: MovementFilterValues;
  accounts: readonly FilterAccountOption[];
  categories: readonly FilterCategoryOption[];
  /** The from date is after the to date: the list is not reloaded until it is fixed. */
  rangeInvalid: boolean;
  /** Receives the whole next filter set. */
  onPreview?: (text: string) => void;
  onChange: (next: MovementFilterValues) => void;
  onClear: () => void;
  /** Lets the container move focus here once a clear action removes the control that had it. */
  firstControlRef?: Ref<HTMLElement> | undefined;
  /** Renders the tag box; the container supplies it so the bar stays presentational. */
  renderTagField?: ((control: FilterTagFieldControl) => ReactNode) | undefined;
  /** Every control is off: the list is a copy kept on the device and cannot be filtered. */
  disabled?: boolean;
  /** The dates are one whole month that the month stepper already shows: no chip repeats it. */
  rangeShownElsewhere?: boolean;
}

const INDENT = '   ';

interface DateFieldProps {
  id: string;
  value: string | undefined;
  disabled: boolean;
  invalid: boolean;
  describedBy: string | undefined;
  onCommit: (value: string) => void;
}

/**
 * A date input that keeps what is being typed. The browser reports partial dates while the year is
 * typed (`0002-09-01`); those stay in the box and only a real day (or an empty box) becomes a
 * filter, because the URL round trip would drop the partial one and wipe the box.
 */
function DateField({ id, value, disabled, invalid, describedBy, onCommit }: DateFieldProps) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => {
    setDraft(value ?? '');
  }, [value]);

  return (
    <Input
      id={id}
      disabled={disabled}
      type="date"
      className="min-w-0"
      value={draft}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      onChange={(event) => {
        const next = event.currentTarget.value;
        setDraft(next);
        if (next === '' || movementFilterShape.from.safeParse(next).success) onCommit(next);
      }}
    />
  );
}

/** A copy of `filters` with `key` set, or unset when `value` is empty. */
function withValue<K extends keyof MovementFilterValues>(
  filters: MovementFilterValues,
  key: K,
  value: MovementFilterValues[K] | '',
): MovementFilterValues {
  return { ...filters, [key]: value === '' ? undefined : value };
}

/** The filter bar. It never fetches and never touches the URL: the container owns both. */
export function MovementFilters({
  filters,
  accounts,
  categories,
  rangeInvalid,
  onPreview,
  onChange,
  onClear,
  firstControlRef,
  renderTagField,
  disabled = false,
  rangeShownElsewhere = false,
}: MovementFiltersProps) {
  const t = useTranslations('movements');
  const labels = useTranslations('fynix');
  const [query, setQuery] = useState(filters.q ?? '');
  useEffect(() => {
    setQuery(filters.q ?? '');
    onPreview?.('');
  }, [filters.q, onPreview]);
  const id = useId();
  const rangeMessageId = `${id}-range`;
  // Until the person toggles the panel it follows the screen; after that it stays where they left it.
  const [userOpen, setUserOpen] = useState<boolean | undefined>(undefined);
  // Beside the menu there is room for them, so they are in view from the start.
  const compact = useCompactViewport();
  const open = userOpen ?? (rangeInvalid || !compact);
  const panelCount = [
    filters.accountId,
    filters.categoryId,
    rangeShownElsewhere ? undefined : (filters.from ?? filters.to),
    filters.tag,
    filters.hideAdjustments === 'true' ? 'true' : undefined,
  ].filter((value) => value !== undefined).length;
  const accountLabel = accounts.find((account) => account.id === filters.accountId)?.label;
  const categoryLabel = categories.find((category) => category.id === filters.categoryId)?.label;
  const locale = useLocale();
  // A filter day is a calendar date, so it is formatted in UTC to stay that same day.
  const day = (value: string) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${value}T00:00:00Z`),
    );
  const rangeLabel =
    filters.from !== undefined && filters.to !== undefined
      ? t('filters.rangeBetween', { from: day(filters.from), to: day(filters.to) })
      : filters.from !== undefined
        ? t('filters.rangeFrom', { from: day(filters.from) })
        : filters.to !== undefined
          ? t('filters.rangeTo', { to: day(filters.to) })
          : undefined;
  // What is on, in view while the panel is folded: each one is a chip that takes it off.
  const activeChips: { key: string; label: string; without: MovementFilterValues }[] = [
    ...(filters.categoryId === undefined
      ? []
      : [
          {
            key: 'categoryId',
            label: categoryLabel ?? t('filters.category'),
            without: withValue(filters, 'categoryId', ''),
          },
        ]),
    ...(filters.accountId === undefined
      ? []
      : [
          {
            key: 'accountId',
            label: accountLabel ?? t('filters.account'),
            without: withValue(filters, 'accountId', ''),
          },
        ]),
    ...(rangeLabel === undefined || rangeShownElsewhere
      ? []
      : [
          {
            key: 'range',
            label: rangeLabel,
            without: { ...filters, from: undefined, to: undefined },
          },
        ]),
    ...(filters.tag === undefined
      ? []
      : [{ key: 'tag', label: `#${filters.tag}`, without: withValue(filters, 'tag', '') }]),
    ...(filters.hideAdjustments === 'true'
      ? [
          {
            key: 'hideAdjustments',
            label: t('filters.hideAdjustments'),
            without: withValue(filters, 'hideAdjustments', ''),
          },
        ]
      : []),
  ];

  return (
    <form
      role="search"
      aria-label={t('filters.title')}
      className="grid gap-3 rounded-card bg-hero p-4 text-hero-foreground"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled) {
          onPreview?.('');
          onChange(withValue(filters, 'q', query.trim()));
        }
      }}
    >
      <h2 className="text-heading">{labels('search')}</h2>
      <div className="flex gap-2">
        <Input
          disabled={disabled}
          type="search"
          maxLength={100}
          aria-label={t('list.searchLabel')}
          placeholder={labels('query')}
          className="min-w-0 flex-1 bg-card text-card-foreground"
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            onPreview?.(event.currentTarget.value);
          }}
        />
        <Button disabled={disabled} type="submit">
          {labels('submit')}
        </Button>
      </div>
      <fieldset disabled={disabled} className="m-0 grid min-w-0 gap-3 border-0 p-0">
        {/* The kind of movement is the filter people reach for: one tap, always in view. */}
        <div
          role="group"
          aria-label={t('filters.type')}
          className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
        >
          {[undefined, ...CREATABLE_MOVEMENT_TYPES].map((type) => {
            const pressed = filters.type === type;
            return (
              <button
                key={type ?? 'all'}
                type="button"
                disabled={disabled}
                aria-pressed={pressed}
                className={cn(
                  'inline-flex min-h-11 shrink-0 items-center rounded-pill px-4 text-small font-medium whitespace-nowrap transition-colors outline-none motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
                  pressed
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-card text-foreground hover:bg-surface',
                )}
                onClick={() => {
                  onChange(withValue(filters, 'type', type ?? ''));
                }}
              >
                {type === undefined ? t('filters.all') : t(`filters.types.${type}`)}
              </button>
            );
          })}
        </div>
        {activeChips.length === 0 ? null : (
          <ul role="list" aria-label={t('filters.active')} className="flex flex-wrap gap-2">
            {activeChips.map((chip) => (
              <li key={chip.key}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={t('filters.remove', { name: chip.label })}
                  className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-pill bg-primary/10 pr-3 pl-4 text-small font-semibold text-primary transition-colors outline-none hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 motion-reduce:transition-none"
                  onClick={() => {
                    onChange(chip.without);
                  }}
                >
                  <span className="truncate">{chip.label}</span>
                  <X aria-hidden className="size-4 shrink-0" />
                </button>
              </li>
            ))}
            {activeChips.length > 0 ? (
              <li>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  onClick={onClear}
                >
                  {t('filters.clear')}
                </Button>
              </li>
            ) : null}
          </ul>
        )}
        <details open={open} className="group rounded-card bg-card px-4 py-1 open:pb-4">
          <summary
            ref={firstControlRef}
            onClick={(event) => {
              // The state decides, so a change of screen width does not count as a choice.
              event.preventDefault();
              setUserOpen(!open);
            }}
            className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg text-small font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"
          >
            <SlidersHorizontal aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            {t('filters.title')}
            {panelCount === 0 ? null : (
              <span className="inline-flex min-w-6 items-center justify-center rounded-pill bg-primary px-1.5 text-caption text-primary-foreground">
                <span aria-hidden="true">{panelCount}</span>
                <span className="sr-only">{t('filters.activeCount', { count: panelCount })}</span>
              </span>
            )}
            <ChevronDown
              aria-hidden
              className="ml-auto size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="mt-2 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <div className="grid min-w-0 content-start gap-2">
              <Label htmlFor={`${id}-account`}>{t('filters.account')}</Label>
              <Select
                id={`${id}-account`}
                disabled={disabled}
                value={filters.accountId ?? ''}
                onChange={(event) => {
                  onChange(withValue(filters, 'accountId', event.currentTarget.value));
                }}
              >
                <option value="">{t('filters.allAccounts')}</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid min-w-0 content-start gap-2">
              <Label htmlFor={`${id}-category`}>{t('filters.category')}</Label>
              <Select
                id={`${id}-category`}
                disabled={disabled}
                value={filters.categoryId ?? ''}
                onChange={(event) => {
                  onChange(withValue(filters, 'categoryId', event.currentTarget.value));
                }}
              >
                <option value="">{t('filters.allCategories')}</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.indent ? `${INDENT}${category.label}` : category.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 md:col-span-2">
              <div className="grid min-w-0 gap-2">
                <Label htmlFor={`${id}-from`}>{t('filters.from')}</Label>
                <DateField
                  id={`${id}-from`}
                  disabled={disabled}
                  value={filters.from}
                  invalid={rangeInvalid}
                  describedBy={rangeInvalid ? rangeMessageId : undefined}
                  onCommit={(value) => {
                    onChange(withValue(filters, 'from', value));
                  }}
                />
              </div>
              <div className="grid min-w-0 gap-2">
                <Label htmlFor={`${id}-to`}>{t('filters.to')}</Label>
                <DateField
                  id={`${id}-to`}
                  disabled={disabled}
                  value={filters.to}
                  invalid={rangeInvalid}
                  describedBy={rangeInvalid ? rangeMessageId : undefined}
                  onCommit={(value) => {
                    onChange(withValue(filters, 'to', value));
                  }}
                />
              </div>
            </div>
            {rangeInvalid ? (
              <p
                id={rangeMessageId}
                role="alert"
                className="text-small text-destructive md:col-span-full"
              >
                {t('filters.invalidRange')}
              </p>
            ) : null}
            <div className="grid min-w-0 md:col-span-2">
              {renderTagField?.({
                value: filters.tag === undefined ? [] : [filters.tag],
                onChange: (tags) => {
                  // One tag per filter: the newest choice replaces the previous one.
                  onChange(withValue(filters, 'tag', tags.at(-1) ?? ''));
                },
              })}
            </div>
            <div className="flex min-h-11 items-center gap-3 self-end md:col-span-2">
              <Checkbox
                id={`${id}-hide-adjustments`}
                disabled={disabled}
                checked={filters.hideAdjustments === 'true'}
                onChange={(event) => {
                  onChange(
                    withValue(
                      filters,
                      'hideAdjustments',
                      event.currentTarget.checked ? 'true' : '',
                    ),
                  );
                }}
              />
              <Label
                htmlFor={`${id}-hide-adjustments`}
                className="min-h-11 cursor-pointer items-center"
              >
                {t('filters.hideAdjustments')}
              </Label>
            </div>
          </div>
        </details>
      </fieldset>
    </form>
  );
}
