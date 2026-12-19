'use client';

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
}

/** The period picker and the download button of the data export (FEAT-018). Fetches nothing. */
export function DataExportSettings({
  months,
  status,
  offline,
  onMonthsChange,
  onDownload,
}: DataExportSettingsProps) {
  const t = useTranslations('dataExport');
  const pending = status.kind === 'pending';
  const options = DATA_EXPORT_MONTHS.map((count) => ({
    value: String(count),
    label: t('period.option', { count }),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t('card.title')}</CardTitle>
        <CardDescription>{t('card.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <SegmentedField
          label={t('period.label')}
          name="months"
          options={options}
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
        <Button disabled={pending || offline} onClick={onDownload}>
          <Download aria-hidden />
          {pending ? t('actions.downloading') : t('actions.download')}
        </Button>
      </CardContent>
    </Card>
  );
}
