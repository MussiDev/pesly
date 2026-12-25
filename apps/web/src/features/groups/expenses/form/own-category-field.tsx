'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  CategoryChips,
  type CategoryChipOption,
} from '@/features/movements/components/category-chips';

interface OwnCategoryFieldProps {
  categories: readonly CategoryChipOption[];
  categoryId: string;
  error: string | undefined;
  onChange: (id: string) => void;
}

/**
 * The category the caller's own share takes. It follows the group's one, so it is only said; the
 * picker opens on request, or when no category of the caller matches.
 */
export function OwnCategoryField({
  categories,
  categoryId,
  error,
  onChange,
}: OwnCategoryFieldProps) {
  const t = useTranslations('groups.expenses.form');
  const tAll = useTranslations();
  const errorId = useId();
  const [changing, setChanging] = useState(false);
  const picked = categories.find((category) => category.id === categoryId);

  if (picked !== undefined && !changing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted px-3 py-1.5">
        <p className="min-w-0 text-small">
          <span className="text-muted-foreground">{t('ownCategory')}</span>{' '}
          <span className="font-semibold">{picked.label}</span>
        </p>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setChanging(true);
          }}
        >
          <span aria-hidden="true">{t('ownCategoryChange')}</span>
          <span className="sr-only">{t('ownCategoryChangeLabel')}</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 min-w-0 gap-2">
      <CategoryChips
        label={t('fields.personalCategory')}
        name="personalCategoryId"
        categories={categories}
        defaultValue=""
        value={categoryId}
        onChange={(id) => {
          setChanging(true);
          onChange(id);
        }}
        invalid={Boolean(error)}
        describedBy={error ? `${errorId}-message` : undefined}
      />
      {error ? (
        <p id={`${errorId}-message`} className="text-small text-destructive">
          {tAll(error)}
        </p>
      ) : null}
    </div>
  );
}
