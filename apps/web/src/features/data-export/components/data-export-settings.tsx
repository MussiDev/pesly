'use client';

import {
  DATA_EXPORT_FILE_FORMATS,
  DATA_EXPORT_MAX_MONTHS,
  DATA_EXPORT_MONTHS,
  DATA_EXPORT_SECTIONS,
  type DataExportFileFormat,
  type DataExportSection,
} from '@pesly/shared';
import { CircleAlert, CircleCheck, Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormControl, FormItem, FormLabel } from '@/components/ui/form';
import { Panel } from '@/components/ui/panel';
import { SegmentedField } from '@/components/ui/segmented-field';
import type { PeriodChoice } from '../export-period';
import { useSectionNames } from '../use-section-names';

export type DataExportStatus =
  { kind: 'idle' } | { kind: 'pending' } | { kind: 'done'; fileName: string } | { kind: 'failed' };

export interface DataExportSettingsProps {
  period: PeriodChoice;
  /** The two dates do not make a period the API accepts. */
  periodInvalid: boolean;
  format: DataExportFileFormat;
  sections: readonly DataExportSection[];
  status: DataExportStatus;
  offline: boolean;
  onPeriodChange: (period: PeriodChoice) => void;
  onFormatChange: (format: DataExportFileFormat) => void;
  onSectionsChange: (sections: DataExportSection[]) => void;
  onDownload: () => void;
}

/** What to export, of when and as what (FEAT-018). Fetches nothing. */
export function DataExportSettings({
  period,
  periodInvalid,
  format,
  sections,
  status,
  offline,
  onPeriodChange,
  onFormatChange,
  onSectionsChange,
  onDownload,
}: DataExportSettingsProps) {
  const t = useTranslations('dataExport');
  const tFynix = useTranslations('fynix');
  const names = useSectionNames();
  const pending = status.kind === 'pending';
  const all = sections.length === DATA_EXPORT_SECTIONS.length;
  const periods = [
    ...DATA_EXPORT_MONTHS.map((count) => ({
      value: String(count),
      label: t('period.option', { count }),
    })),
    { value: 'custom', label: t('period.custom') },
  ];

  return (
    <Panel title={t('card.title')} description={t('card.description')}>
      <SegmentedField
        label={t('period.label')}
        name="months"
        options={periods}
        value={period.kind === 'custom' ? 'custom' : String(period.months)}
        onChange={(value) => {
          const months = DATA_EXPORT_MONTHS.find((count) => String(count) === value);
          onPeriodChange(
            months === undefined
              ? { kind: 'custom', from: '', to: '' }
              : { kind: 'months', months },
          );
        }}
        disabled={pending}
        hint={
          period.kind === 'custom'
            ? t('period.customHint', { max: DATA_EXPORT_MAX_MONTHS })
            : t('period.hint')
        }
      />
      {period.kind === 'custom' ? (
        <div className="grid grid-cols-2 gap-3">
          {(['from', 'to'] as const).map((end) => (
            <FormItem key={end}>
              <FormLabel>{t(`period.${end}`)}</FormLabel>
              <FormControl
                type="date"
                value={period[end]}
                disabled={pending}
                onChange={(event) => {
                  onPeriodChange({ ...period, [end]: event.target.value });
                }}
              />
            </FormItem>
          ))}
          {periodInvalid && period.from !== '' && period.to !== '' ? (
            <p role="alert" className="col-span-2 text-small text-destructive">
              {t('period.invalid', { max: DATA_EXPORT_MAX_MONTHS })}
            </p>
          ) : null}
        </div>
      ) : null}
      <fieldset className="grid gap-2" disabled={pending}>
        <legend className="mb-2 text-small">{tFynix('selection')}</legend>
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => {
            onSectionsChange(all ? [] : [...DATA_EXPORT_SECTIONS]);
          }}
        >
          {all ? t('sections.none') : t('sections.all')}
        </Button>
        <div className="grid gap-2 sm:grid-cols-2">
          {DATA_EXPORT_SECTIONS.map((section) => (
            <label
              key={section}
              className="flex min-h-11 items-center gap-3 rounded-lg bg-surface px-3 text-small"
            >
              <Checkbox
                checked={sections.includes(section)}
                onChange={() => {
                  onSectionsChange(
                    DATA_EXPORT_SECTIONS.filter(
                      (candidate) => sections.includes(candidate) !== (candidate === section),
                    ),
                  );
                }}
              />
              {names[section]}
            </label>
          ))}
        </div>
        {sections.length === 0 ? (
          <p role="alert" className="text-small text-destructive">
            {tFynix('choose')}
          </p>
        ) : null}
      </fieldset>
      <SegmentedField
        label={tFynix('format')}
        name="format"
        options={DATA_EXPORT_FILE_FORMATS.map((value) => ({ value, label: value.toUpperCase() }))}
        value={format}
        onChange={(value) => {
          const picked = DATA_EXPORT_FILE_FORMATS.find((candidate) => candidate === value);
          if (picked !== undefined) onFormatChange(picked);
        }}
        disabled={pending}
        hint={format === 'json' ? t('card.json') : tFynix('minor')}
      />
      <p className="text-small text-muted-foreground">{t('privacy')}</p>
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
        <p role="status" className="text-small text-muted-foreground">
          {t('offline')}
        </p>
      ) : null}
      <Button
        disabled={pending || offline || periodInvalid || sections.length === 0}
        onClick={onDownload}
      >
        <Download aria-hidden />
        {pending ? t('actions.downloading') : t('actions.download')}
      </Button>
    </Panel>
  );
}
