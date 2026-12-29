'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { CategoryVisual } from '@/features/categories/components/category-visual';
import { cn } from '@/lib/utils';

export interface CategoryChipOption {
  id: string;
  label: string;
  /** The parent category; `null` (or an id not among the options) makes it a top-level tile. */
  parentId?: string | null | undefined;
  icon?: string | undefined;
  color?: string | undefined;
}

/** The tiles of one row, all that shows until the rest is asked for. */
const ROW_SIZE = 4;

/** A longer word does not fit one of four columns, so its tile takes two rather than splitting it. */
const LONG_WORD = 12;

const hasLongWord = (label: string) => label.split(/\s+/).some((word) => word.length >= LONG_WORD);

interface CategoryChipsProps {
  /** The group's accessible name, shown as the field's label. */
  label: string;
  categories: readonly CategoryChipOption[];
  defaultValue: string;
  invalid: boolean;
  describedBy: string | undefined;
  /** The radios' form name; two pickers in one form need two names. */
  name?: string;
  /** Controlled value; with it the picker follows `value` and reports picks through `onChange`. */
  value?: string;
  onChange?: (id: string) => void;
}

/**
 * The categories of the chosen type: the top-level ones as icon tiles, one row until "All" is tapped, and the
 * subcategories of the tile in use as chips below it. Every option is a real radio button named
 * `name` (`categoryId` by default), so the form reads it like any other field and the keyboard
 * works.
 */
export function CategoryChips({
  label,
  categories,
  defaultValue,
  invalid,
  describedBy,
  name = 'categoryId',
  value,
  onChange,
}: CategoryChipsProps) {
  const t = useTranslations('movements.fields');
  const [own, setOwn] = useState(defaultValue);
  const [showAll, setShowAll] = useState(false);
  const selected = value ?? own;
  const setSelected = (id: string) => {
    setOwn(id);
    onChange?.(id);
  };
  const ids = new Set(categories.map((category) => category.id));
  const isTop = (category: CategoryChipOption) =>
    category.parentId === null || category.parentId === undefined || !ids.has(category.parentId);
  const parents = categories.filter(isTop);
  const childrenOf = (parentId: string) =>
    categories.filter((category) => !isTop(category) && category.parentId === parentId);
  const picked = categories.find((category) => category.id === selected);
  // The tile whose subcategories show: the picked one, or the parent of a picked subcategory.
  const openParent = picked === undefined ? undefined : isTop(picked) ? picked.id : picked.parentId;

  // One row is enough for the usual ones, which come first; the picked one is always among them.
  const row = parents.slice(0, ROW_SIZE);
  const openTile = parents.find((category) => category.id === openParent);
  const visible =
    showAll || openTile === undefined || row.includes(openTile)
      ? row
      : [...row.slice(0, ROW_SIZE - 1), openTile];

  const radio = (category: CategoryChipOption) => (
    <input
      type="radio"
      name={name}
      value={category.id}
      checked={selected === category.id}
      onChange={() => {
        setSelected(category.id);
      }}
      required
      aria-invalid={invalid}
      className="peer sr-only"
    />
  );

  return (
    <fieldset
      className="relative m-0 grid min-w-0 gap-2 border-0 p-0"
      aria-describedby={describedBy}
    >
      <legend
        data-error={invalid}
        className="mb-2 text-small font-medium data-[error=true]:text-destructive"
      >
        {label}
      </legend>
      {parents.length > ROW_SIZE ? (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => {
            setShowAll(!showAll);
          }}
          className="absolute -top-10 right-0 min-h-11 rounded-md px-1 text-small font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t(showAll ? 'categoryLess' : 'categoryAll')}
        </button>
      ) : null}
      <div className="grid grid-cols-2 gap-1.5 min-[22.5rem]:grid-cols-4">
        {parents.map((category) => (
          <label
            key={category.id}
            hidden={!showAll && !visible.includes(category)}
            className={cn(
              'relative min-w-0 cursor-pointer',
              hasLongWord(category.label) && 'col-span-2',
            )}
          >
            {radio(category)}
            <span
              className={cn(
                'flex h-full min-h-12 items-center gap-2 rounded-xl border border-border bg-card px-2 py-2 transition-colors active:bg-muted motion-reduce:transition-none',
                'min-[22.5rem]:min-h-18 min-[22.5rem]:flex-col min-[22.5rem]:justify-center min-[22.5rem]:gap-1.5 min-[22.5rem]:px-0.5 min-[22.5rem]:text-center',
                'peer-checked:border-primary peer-checked:bg-accent peer-checked:text-accent-foreground',
                'peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
                openParent === category.id && 'border-primary',
                invalid && 'border-destructive',
              )}
            >
              <CategoryVisual
                icon={category.icon ?? ''}
                color={category.color ?? ''}
                name={category.label}
                className="size-8 [&>svg]:size-4"
              />
              <span className="line-clamp-3 min-w-0 text-caption leading-tight font-semibold wrap-break-word min-[22.5rem]:w-full">
                {category.label}
              </span>
            </span>
          </label>
        ))}
      </div>
      {parents.map((parent) => {
        const children = childrenOf(parent.id);
        if (children.length === 0) return null;
        return (
          <div
            key={parent.id}
            role="group"
            aria-label={t('subcategories', { name: parent.label })}
            hidden={openParent !== parent.id}
            className="flex flex-wrap gap-2 pt-1"
          >
            {children.map((category) => (
              <label key={category.id} className="relative cursor-pointer">
                {radio(category)}
                <span
                  className={cn(
                    'inline-flex min-h-11 items-center rounded-pill border bg-card px-4 text-small font-semibold whitespace-nowrap transition-colors motion-reduce:transition-none',
                    'peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground',
                    'peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
                    invalid && 'border-destructive',
                  )}
                >
                  {category.label}
                </span>
              </label>
            ))}
          </div>
        );
      })}
    </fieldset>
  );
}
