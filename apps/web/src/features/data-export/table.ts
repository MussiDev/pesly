import type { DataExportResponse } from '@pesly/shared';
import { downloadFile } from '@/lib/download-file';

export const sections = [
  'accounts',
  'categories',
  'movements',
  'creditCards',
  'statements',
  'installmentPurchases',
  'groupExpenses',
  'recurringPayments',
  'budgets',
] as const;
export type Section = (typeof sections)[number];
export type ExportFormat = 'json' | 'csv' | 'xlsx';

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

export function exportTable(data: DataExportResponse, chosen: readonly Section[]) {
  const records: { section: Section; record: Record<string, unknown> }[] = chosen.flatMap(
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

export async function downloadTable(
  data: DataExportResponse,
  format: Exclude<ExportFormat, 'json'>,
  chosen: readonly Section[],
  fileName: string,
) {
  const table = exportTable(data, chosen);
  if (format === 'csv') downloadFile(csv(table), fileName, 'text/csv;charset=utf-8');
  else {
    const { default: write } = await import('write-excel-file/browser');
    await write(table.map((row) => row.map((value) => ({ type: String, value })))).toFile(fileName);
  }
}
