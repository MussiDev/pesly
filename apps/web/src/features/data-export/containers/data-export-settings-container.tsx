'use client';

import {
  DATA_EXPORT_DEFAULT_MONTHS,
  DATA_EXPORT_SECTIONS,
  dataExportFileName,
  todayInTimeZone,
  type DataExportFileFormat,
  type DataExportSection,
  type RecentDataExport,
} from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { Panel } from '@/components/ui/panel';
import { Remote } from '@/components/ui/remote';
import { deviceTimeZone } from '@/features/profile/time-zones';
import { useRouter } from '@/i18n/navigation';
import type { DataExportPeriod } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import { useOnlineStatus } from '@/lib/connectivity';
import { DataExportSettings, type DataExportStatus } from '../components/data-export-settings';
import { ExportPreview } from '../components/export-preview';
import { RecentExports } from '../components/recent-exports';
import { previewRange, requestedPeriod, type PeriodChoice } from '../export-period';
import { downloadExport } from '../table';

/**
 * Asks the API for the export and saves it as `pesly-export-<today>` (FEAT-018 FR-06). What was
 * chosen is kept in the account, so the same export can be made again.
 */
export function DataExportSettingsContainer() {
  const t = useTranslations('dataExport');
  const api = useApiClient();
  const router = useRouter();
  const online = useOnlineStatus();
  const [format, setFormat] = useState<DataExportFileFormat>('json');
  const [sections, setSections] = useState<DataExportSection[]>([...DATA_EXPORT_SECTIONS]);
  const [choice, setChoice] = useState<PeriodChoice>({
    kind: 'months',
    months: DATA_EXPORT_DEFAULT_MONTHS,
  });
  const [status, setStatus] = useState<DataExportStatus>({ kind: 'idle' });
  /** The list as the API answered it to the last download; until then, what was read. */
  const [recorded, setRecorded] = useState<readonly RecentDataExport[]>();

  const today = todayInTimeZone(new Date(), deviceTimeZone() ?? 'UTC');
  const period = requestedPeriod(choice, today);

  async function download(
    wanted: DataExportPeriod,
    chosen: readonly DataExportSection[],
    file: DataExportFileFormat,
  ) {
    setStatus({ kind: 'pending' });
    const result = await api.getDataExport(wanted);
    if (!result.ok) {
      if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      setStatus({ kind: 'failed' });
      return;
    }
    // `to` is the last day of the period in the user's zone, as the API computed it.
    const fileName = dataExportFileName(result.data.to).replace('.json', `.${file}`);
    try {
      await downloadExport(result.data, file, chosen, fileName);
    } catch {
      setStatus({ kind: 'failed' });
      return;
    }
    setStatus({ kind: 'done', fileName });
    // The file is already there: failing to remember it is not an error the user can act on.
    const { from, to } = result.data;
    const kept = await api.recordDataExport({ from, to, sections: [...chosen], format: file });
    if (kept.ok) setRecorded(kept.data.exports);
  }

  const changed =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setStatus({ kind: 'idle' });
    };
  const loadRecent = useCallback(async () => {
    const result = await api.getRecentDataExports();
    return result.ok ? result.data.exports : null;
  }, [api]);
  const again = (taken: RecentDataExport) => {
    void download({ from: taken.from, to: taken.to }, taken.sections, taken.format);
  };
  const busy = status.kind === 'pending' || !online;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <DataExportSettings
        period={choice}
        periodInvalid={period === null}
        format={format}
        sections={sections}
        status={status}
        offline={!online}
        onPeriodChange={changed(setChoice)}
        onFormatChange={changed(setFormat)}
        onSectionsChange={changed(setSections)}
        onDownload={() => {
          if (period !== null) void download(period, sections, format);
        }}
      />
      <div className="grid gap-6">
        <Panel title={t('preview.title')}>
          {period === null ? (
            <p className="text-small text-muted-foreground">{t('preview.unavailable')}</p>
          ) : (
            <Preview {...previewRange(period, today)} />
          )}
        </Panel>
        <Panel title={t('recent.title')} description={t('recent.description')}>
          {recorded ? (
            <RecentExports exports={recorded} disabled={busy} onAgain={again} />
          ) : (
            <Remote load={loadRecent}>
              {(exports) => <RecentExports exports={exports} disabled={busy} onAgain={again} />}
            </Remote>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Preview({ from, to, clamped }: { from: string; to: string; clamped: boolean }) {
  const api = useApiClient();
  const load = useCallback(async () => {
    const result = await api.getIncomeExpenses({ from, to });
    return result.ok ? result.data : null;
  }, [api, from, to]);
  return (
    <Remote load={load}>{(report) => <ExportPreview report={report} clamped={clamped} />}</Remote>
  );
}
