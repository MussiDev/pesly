'use client';

import {
  DATA_EXPORT_DEFAULT_MONTHS,
  dataExportFileName,
  type DataExportMonths,
} from '@pesly/shared';
import { downloadTable, sections, type ExportFormat, type Section } from '../table';
import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import { useOnlineStatus } from '@/lib/connectivity';
import { downloadFile } from '@/lib/download-file';
import { DataExportSettings, type DataExportStatus } from '../components/data-export-settings';

/** Asks the API for the export and saves it as `pesly-export-<today>.json` (FEAT-018 FR-06). */
export function DataExportSettingsContainer() {
  const api = useApiClient();
  const router = useRouter();
  const online = useOnlineStatus();
  const [format, setFormat] = useState<ExportFormat>('json');
  const [chosen, setChosen] = useState<Section[]>([...sections]);
  const [months, setMonths] = useState<DataExportMonths>(DATA_EXPORT_DEFAULT_MONTHS);
  const [status, setStatus] = useState<DataExportStatus>({ kind: 'idle' });

  async function download() {
    setStatus({ kind: 'pending' });
    const result = await api.getDataExport({ months });
    if (!result.ok) {
      if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      setStatus({ kind: 'failed' });
      return;
    }
    // `to` is today in the user's zone, as the API computed the period with it.
    const fileName = dataExportFileName(result.data.to).replace('.json', '.' + format);
    if (format !== 'json') {
      try {
        await downloadTable(result.data, format, chosen, fileName);
      } catch {
        setStatus({ kind: 'failed' });
        return;
      }
    } else downloadFile(JSON.stringify(result.data, null, 2), fileName, 'application/json');
    setStatus({ kind: 'done', fileName });
  }

  return (
    <DataExportSettings
      months={months}
      options={{
        format,
        chosen,
        onFormat: (next) => {
          setStatus({ kind: 'idle' });
          setFormat(next);
        },
        onSection: (next) => {
          setStatus({ kind: 'idle' });
          setChosen((prev) =>
            prev.includes(next) ? prev.filter((v) => v !== next) : [...prev, next],
          );
        },
      }}
      status={status}
      offline={!online}
      onMonthsChange={(value) => {
        setMonths(value);
        setStatus({ kind: 'idle' });
      }}
      onDownload={() => void download()}
    />
  );
}
