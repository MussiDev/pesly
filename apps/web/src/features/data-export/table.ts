import {
  DATA_EXPORT_SECTIONS,
  type DataExportFileFormat,
  type DataExportResponse,
  type DataExportSection,
} from '@pesly/shared';
import { downloadFile } from '@/lib/download-file';

export function csv(rows: readonly string[][]) {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((value) => {
            // Spreadsheets can evaluate even a quoted cell. Only allow a leading minus for literal numbers.
            const safe =
              /^[\s\uFEFF]*[=@+-]/u.test(value) && !/^-[0-9]+(?:[.,][0-9]+)?$/.test(value)
                ? "'" + value
                : value;
            return '"' + safe.replaceAll('"', '""') + '"';
          })
          .join(','),
      )
      .join('\r\n')
  );
}

export function exportTable(data: DataExportResponse, chosen: readonly DataExportSection[]) {
  const records: { section: DataExportSection; record: Record<string, unknown> }[] = chosen.flatMap(
    (section) => data[section].map((record) => ({ section, record })),
  );
  const keys = [...new Set(records.flatMap(({ record }) => Object.keys(record)))];
  return [
    ['section', ...keys],
    ...records.map(({ section, record }) => [
      section,
      ...keys.map((key) => {
        const value = record[key];
        return value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value);
      }),
    ]),
  ];
}

/** The whole export without the sections left out. */
function exportJson(data: DataExportResponse, chosen: readonly DataExportSection[]): string {
  const left = new Set<string>(DATA_EXPORT_SECTIONS.filter((section) => !chosen.includes(section)));
  const kept = Object.fromEntries(Object.entries(data).filter(([key]) => !left.has(key)));
  return JSON.stringify(kept, null, 2);
}

export async function downloadExport(
  data: DataExportResponse,
  format: DataExportFileFormat,
  chosen: readonly DataExportSection[],
  fileName: string,
) {
  if (format === 'json') {
    downloadFile(exportJson(data, chosen), fileName, 'application/json');
    return;
  }
  const table = exportTable(data, chosen);
  if (format === 'csv') downloadFile(csv(table), fileName, 'text/csv;charset=utf-8');
  else {
    const { default: write } = await import('write-excel-file/browser');
    await write(table.map((row) => row.map((value) => ({ type: String, value })))).toFile(fileName);
  }
}
