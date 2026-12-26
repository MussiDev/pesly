import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { addMonths } from '@pesly/shared';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import type { Locale } from '@/i18n/routing';
import { formatMonth } from '@/lib/format-month';
import { cn } from '@/lib/utils';
import type { ChosenPeriod, MovementPeriod } from '../movement-period';

export interface MovementPeriodPickerProps {
  locale: Locale;
  period: MovementPeriod;
  /** The user's current month (`YYYY-MM`): where the stepper starts and how far it goes. */
  currentMonth: string;
  onPeriodChange: (period: ChosenPeriod) => void;
  /** Drawn on the navy card, in its colours and with no surface of its own. */
  onHero?: boolean;
}

const HERO_BUTTON =
  'hover:bg-hero-foreground/10 hover:text-hero-foreground active:bg-hero-foreground/15 active:text-hero-foreground';

function chipClass(onHero: boolean, pressed: boolean): string | undefined {
  if (!onHero) return undefined;
  return cn(
    HERO_BUTTON,
    'border-transparent',
    pressed ? 'bg-hero-foreground/15 text-hero-foreground' : 'bg-transparent text-hero-muted',
  );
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
  onHero = false,
}: MovementPeriodPickerProps) {
  const t = useTranslations('movements.summary');
  const shown = period.kind === 'month' ? period.month : currentMonth;
  // `YYYY-MM` strings compare in calendar order.
  const atLatest = shown >= currentMonth;
  return (
    <div
      role="group"
      aria-label={t('period')}
      className={cn(
        'flex items-center gap-1',
        onHero ? '-mx-2 text-hero-foreground' : 'rounded-card bg-card p-1.5 shadow-xs',
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={onHero ? HERO_BUTTON : undefined}
        aria-label={t('periods.previous')}
        onClick={() => {
          onPeriodChange({ kind: 'month', month: addMonths(shown, -1) });
        }}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <Chip
        pressed={period.kind === 'month'}
        className={cn('min-w-0 flex-1 px-3', chipClass(onHero, period.kind === 'month'))}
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
        className={onHero ? HERO_BUTTON : undefined}
        aria-label={t('periods.next')}
        disabled={atLatest}
        onClick={() => {
          onPeriodChange({ kind: 'month', month: addMonths(shown, 1) });
        }}
      >
        <ChevronRight aria-hidden />
      </Button>
      {period.kind === 'custom' ? (
        <Chip pressed disabled className={cn('shrink-0 px-3', chipClass(onHero, true))}>
          {t('periods.custom')}
        </Chip>
      ) : (
        <Chip
          pressed={period.kind === 'all'}
          className={cn('shrink-0 px-3', chipClass(onHero, period.kind === 'all'))}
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
