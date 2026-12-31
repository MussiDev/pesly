'use client';

import { sections, type ExportFormat, type Section } from '../table';
import { DATA_EXPORT_MONTHS, type DataExportMonths } from '@pesly/shared';
import { CircleAlert, CircleCheck, Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SegmentedField } from '@/components/ui/segmented-field';

export type DataExportStatus =
  { kind: 'idle' } | { kind: 'pending' } | { kind: 'done'; fileName: string } | { kind: 'failed' };

export interface DataExportSettingsProps {
  months: DataExportMonths;
  status: DataExportStatus;
  offline: boolean;
  onMonthsChange: (months: DataExportMonths) => void;
  onDownload: () => void;
  options?: {
    format: ExportFormat;
    chosen: Section[];
    onFormat: (next: ExportFormat) => void;
    onSection: (next: Section) => void;
  };
}

/** The period picker and the download button of the data export (FEAT-018). Fetches nothing. */
export function DataExportSettings({
  months,
  status,
  offline,
  onMonthsChange,
  onDownload,
  options,
}: DataExportSettingsProps) {
  const t = useTranslations('dataExport');
  const labels = useTranslations();
  const titles: Record<Section, string> = {
    accounts: labels('app.nav.accounts'),
    categories: labels('app.nav.categories'),
    movements: labels('app.nav.movements'),
    creditCards: labels('app.nav.cards'),
    statements: labels('fynix.statements'),
    installmentPurchases: labels('fynix.installmentPurchases'),
    groupExpenses: labels('fynix.groupExpenses'),
    recurringPayments: labels('app.nav.recurring'),
    budgets: labels('app.nav.budgets'),
  };
  const pending = status.kind === 'pending';
  const periods = DATA_EXPORT_MONTHS.map((count) => ({
    value: String(count),
    label: t('period.option', { count }),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t('card.title')}</CardTitle>
        <CardDescription>
          {!options || options.format === 'json' ? t('card.description') : labels('fynix.minor')}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {options ? (
          <fieldset className="grid gap-3" disabled={pending}>
            <legend className="mb-2 text-small">{labels('fynix.format')}</legend>
            <div className="flex gap-4">
              {(['json', 'csv', 'xlsx'] as const).map((format) => (
                <label className="flex min-h-11 items-center gap-2" key={format}>
                  <input
                    type="radio"
                    name="format"
                    value={format}
                    checked={options.format === format}
                    onChange={() => {
                      options.onFormat(format);
                    }}
                  />
                  {format.toUpperCase()}
                </label>
              ))}
            </div>
            {options.format === 'json' ? null : (
              <fieldset className="grid gap-2 sm:grid-cols-2">
                <legend className="mb-2">{labels('fynix.selection')}</legend>
                {sections.map((section) => (
                  <label
                    key={section}
                    className="flex min-h-11 items-center gap-2 rounded-lg bg-surface px-3 text-small"
                  >
                    <input
                      type="checkbox"
                      onChange={() => {
                        options.onSection(section);
                      }}
                      checked={options.chosen.includes(section)}
                    />
                    {titles[section]}
                  </label>
                ))}
                {options.chosen.length === 0 ? <p role="alert">{labels('fynix.choose')}</p> : null}
              </fieldset>
            )}
          </fieldset>
        ) : null}
        <SegmentedField
          label={t('period.label')}
          name="months"
          options={periods}
          value={String(months)}
          onChange={(value) => {
            const picked = DATA_EXPORT_MONTHS.find((count) => String(count) === value);
            if (picked !== undefined) onMonthsChange(picked);
          }}
          disabled={pending}
          hint={t('period.hint')}
        />
        <p className="text-sm text-muted-foreground">{t('privacy')}</p>
        {status.kind === 'failed' ? (
          <Alert variant="destructive" role="alert">
            <CircleAlert aria-hidden />
            <AlertDescription>{t('errors.failed')}</AlertDescription>
          </Alert>
        ) : null}
        {status.kind === 'done' ? (
          <Alert role="status">
            <CircleCheck aria-hidden />
            <AlertDescription>{t('done', { fileName: status.fileName })}</AlertDescription>
          </Alert>
        ) : null}
        {offline ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t('offline')}
          </p>
        ) : null}
        <Button
          disabled={
            pending ||
            offline ||
            (options && options.format !== 'json' && options.chosen.length === 0)
          }
          onClick={onDownload}
        >
          <Download aria-hidden />
          {pending ? t('actions.downloading') : t('actions.download')}
        </Button>
      </CardContent>
    </Card>
  );
}
