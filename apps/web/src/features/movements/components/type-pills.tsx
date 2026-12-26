'use client';

import { CREATABLE_MOVEMENT_TYPES, type CreatableMovementType } from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

interface TypePillsProps {
  value: CreatableMovementType;
  onChange: (type: CreatableMovementType) => void;
  /** The type is locked, as when editing a movement. */
  disabled?: boolean;
}

/** The four movement types as one segmented control, on the navy card that opens the form. */
export function TypePills({ value, onChange, disabled = false }: TypePillsProps) {
  const t = useTranslations('movements');

  return (
    <div
      role="group"
      aria-label={t('fields.type')}
      className="-mx-1.5 flex rounded-pill bg-hero-foreground/12 p-1"
    >
      {CREATABLE_MOVEMENT_TYPES.map((type) => {
        const pressed = type === value;
        return (
          <button
            key={type}
            type="button"
            disabled={disabled}
            aria-pressed={pressed}
            aria-label={t(`types.${type}`)}
            onClick={() => {
              onChange(type);
            }}
            className={cn(
              'min-h-11 min-w-0 flex-auto rounded-pill px-1 text-center text-nav leading-tight font-semibold transition-colors outline-none motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-hero-foreground disabled:cursor-not-allowed',
              pressed
                ? 'bg-hero-foreground text-hero-from'
                : 'text-hero-foreground enabled:hover:bg-hero-foreground/15 disabled:opacity-50',
            )}
          >
            {t(`typesShort.${type}`)}
          </button>
        );
      })}
    </div>
  );
}
