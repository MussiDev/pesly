'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { formatPeriod } from '@/features/credit-cards/format-dates';

/** Only the first letter: the CSS `capitalize` would turn "octubre de 2026" into "Octubre De 2026". */
function capitalizeFirst(text: string, locale: string): string {
  const [first = '', ...rest] = Array.from(text);
  return first.toLocaleUpperCase(locale) + rest.join('');
}

const HERO_BUTTON =
  'hover:bg-hero-foreground/10 hover:text-hero-foreground active:bg-hero-foreground/15 active:text-hero-foreground';

interface MonthSelectorProps {
  /** `YYYY-MM`, the month on screen. */
  month: string;
  isCurrent: boolean;
  canPrevious: boolean;
  canNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
}

/** On the navy card: previous action, the month for the locale and, only on an earlier month, a next action (FR-04). */
export function MonthSelector({
  month,
  isCurrent,
  canPrevious,
  canNext,
  onPrevious,
  onNext,
}: MonthSelectorProps) {
  const t = useTranslations('budgets.list.month');
  const locale = useLocale();
  return (
    <div
      role="group"
      aria-label={t('label')}
      className="-mx-2 flex items-center justify-between gap-2"
    >
      <Button
        variant="ghost"
        size="icon"
        className={HERO_BUTTON}
        aria-label={t('previous')}
        disabled={!canPrevious}
        onClick={onPrevious}
      >
        <ChevronLeft aria-hidden="true" />
      </Button>
      <div className="grid justify-items-center">
        <span aria-live="polite" className="text-body font-medium">
          {capitalizeFirst(formatPeriod(month, locale), locale)}
        </span>
        {isCurrent ? <span className="text-caption text-hero-muted">{t('current')}</span> : null}
      </div>
      {canNext ? (
        <Button
          variant="ghost"
          size="icon"
          className={HERO_BUTTON}
          aria-label={t('next')}
          onClick={onNext}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      ) : (
        <span className="size-11" aria-hidden="true" />
      )}
    </div>
  );
}
