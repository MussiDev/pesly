import {
  addMonths,
  dataExportStart,
  startOfLocalDay,
  todayInTimeZone,
  type DataExportMonths,
} from '@pesly/shared';
import type { ExportWindow } from './export-data';

/** The current month so far plus `months` whole months before it, in `timeZone` (FR-02). */
export function exportWindow(now: Date, timeZone: string, months: DataExportMonths): ExportWindow {
  const to = todayInTimeZone(now, timeZone);
  const from = dataExportStart(to, months);
  return {
    from,
    to,
    fromInstant: startOfLocalDay(from, timeZone),
    firstPeriod: addMonths(from.slice(0, 7), -1),
    months,
    timeZone,
  };
}
