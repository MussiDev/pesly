'use client';

import type { RecentDataExport } from '@pesly/shared';
import { Download, FileDown } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/icon-tile';
import { ListRow } from '@/components/ui/list-row';
import { formatCalendarDate } from '@/features/credit-cards/format-dates';

/** What was downloaded lately; each row makes the same export again with today's data. */
export function RecentExports({
  exports,
  disabled,
  onAgain,
}: {
  exports: readonly RecentDataExport[];
  disabled: boolean;
  onAgain: (taken: RecentDataExport) => void;
}) {
  const t = useTranslations('dataExport.recent');
  const locale = useLocale();
  const format = useFormatter();
  if (exports.length === 0) {
    return <p className="text-small text-muted-foreground">{t('empty')}</p>;
  }
  return (
    <ul aria-label={t('title')} className="divide-y divide-border/70">
      {exports.map((taken) => {
        const range = t('range', {
          from: formatCalendarDate(taken.from, locale),
          to: formatCalendarDate(taken.to, locale),
        });
        const fileFormat = taken.format.toUpperCase();
        return (
          <ListRow
            as="li"
            key={taken.id}
            leading={
              <IconTile>
                <FileDown />
              </IconTile>
            }
            title={range}
            wrapDescription
            description={t('detail', {
              format: fileFormat,
              count: taken.sections.length,
              date: format.dateTime(new Date(taken.createdAt), {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            })}
            trailing={
              <Button
                variant="outline"
                size="sm"
                disabled={disabled}
                aria-label={t('againOf', { range, format: fileFormat })}
                onClick={() => {
                  onAgain(taken);
                }}
              >
                <Download aria-hidden />
                <span className="max-sm:sr-only">{t('again')}</span>
              </Button>
            }
          />
        );
      })}
    </ul>
  );
}
