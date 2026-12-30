import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { formatMonth } from '../format';

export const ALL_MONTHS = 'all';

/** A month select with previous and next buttons; `months` is newest first and never in the future. */
export function MonthPicker({
  months,
  value,
  onChange,
  allLabel,
}: {
  months: readonly string[];
  value: string;
  onChange: (month: string) => void;
  /** Offers an extra option, `ALL_MONTHS`, that stands for no month at all. */
  allLabel?: string;
}) {
  const t = useTranslations('groups.categoryViews.month');
  const language = useLocale() === 'en' ? 'en' : 'es';
  const index = months.indexOf(value);
  const older = index >= 0 ? months[index + 1] : undefined;
  const newer = index > 0 ? months[index - 1] : undefined;
  return (
    <div className="flex items-center gap-1 rounded-card bg-card p-1.5">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('previous')}
        disabled={older === undefined}
        onClick={() => {
          if (older !== undefined) onChange(older);
        }}
      >
        <ChevronLeft aria-hidden="true" />
      </Button>
      <label className="min-w-0 flex-1">
        <span className="sr-only">{t('label')}</span>
        <Select
          className="border-0 text-center font-semibold shadow-none [text-align-last:center]"
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        >
          {allLabel === undefined ? null : <option value={ALL_MONTHS}>{allLabel}</option>}
          {months.map((month) => (
            <option key={month} value={month}>
              {formatMonth(month, language)}
            </option>
          ))}
        </Select>
      </label>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('next')}
        disabled={newer === undefined}
        onClick={() => {
          if (newer !== undefined) onChange(newer);
        }}
      >
        <ChevronRight aria-hidden="true" />
      </Button>
    </div>
  );
}
