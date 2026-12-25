import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { addMonths } from '@pesly/shared';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import type { Locale } from '@/i18n/routing';
import { formatMonth } from '@/lib/format-month';
import type { ChosenPeriod, MovementPeriod } from '../movement-period';

export interface MovementPeriodPickerProps {
  locale: Locale;
  period: MovementPeriod;
  /** The user's current month (`YYYY-MM`): where the stepper starts and how far it goes. */
  currentMonth: string;
  onPeriodChange: (period: ChosenPeriod) => void;
}

/**
 * The whole history, or one month stepped with the arrows; never past the current month. A range
 * typed in the filters shows as a custom chip that cannot be chosen here.
 */
export function MovementPeriodPicker({
  locale,
  period,
  currentMonth,
  onPeriodChange,
}: MovementPeriodPickerProps) {
  const t = useTranslations('movements.summary');
  const shown = period.kind === 'month' ? period.month : currentMonth;
  // `YYYY-MM` strings compare in calendar order.
  const atLatest = shown >= currentMonth;
  return (
    <div
      role="group"
      aria-label={t('period')}
      className="flex items-center gap-1 rounded-card bg-card p-1.5 shadow-xs"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('periods.previous')}
        onClick={() => {
          onPeriodChange({ kind: 'month', month: addMonths(shown, -1) });
        }}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <Chip
        pressed={period.kind === 'month'}
        className="min-w-0 flex-1 px-3"
        onClick={() => {
          onPeriodChange({ kind: 'month', month: shown });
        }}
      >
        <span className="truncate first-letter:uppercase">
          {/* Off, it names what a tap does; the month alone would read as the period in view. */}
          {period.kind === 'month' ? formatMonth(shown, locale) : t('periods.byMonth')}
        </span>
      </Chip>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('periods.next')}
        disabled={atLatest}
        onClick={() => {
          onPeriodChange({ kind: 'month', month: addMonths(shown, 1) });
        }}
      >
        <ChevronRight aria-hidden />
      </Button>
      {period.kind === 'custom' ? (
        <Chip pressed disabled className="shrink-0 px-3">
          {t('periods.custom')}
        </Chip>
      ) : (
        <Chip
          pressed={period.kind === 'all'}
          className="shrink-0 px-3"
          onClick={() => {
            onPeriodChange({ kind: 'all' });
          }}
        >
          {t('periods.all')}
        </Chip>
      )}
    </div>
  );
}
