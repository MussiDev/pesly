import {
  AppError,
  addMonths,
  addDays,
  dataExportStart,
  startOfLocalDay,
  todayInTimeZone,
  type DataExportMonths,
} from '@pesly/shared';
import type { ExportWindow } from './export-data';

/** A period in whole months, or exactly the days between two dates. */
export type ExportPeriod = { months: DataExportMonths } | { from: string; to: string };

/** The window of either kind of period. A range past today ends today; one that starts later fails. */
export function windowOfPeriod(now: Date, timeZone: string, period: ExportPeriod): ExportWindow {
  if ('months' in period) return exportWindow(now, timeZone, period.months);
  const today = todayInTimeZone(now, timeZone);
  const { from } = period;
  if (from > today) throw new AppError('VALIDATION_FAILED', 'VALIDATION_FAILED', ['query.from']);
  const open = period.to >= today;
  const to = open ? today : period.to;
  return {
    from,
    to,
    fromInstant: startOfLocalDay(from, timeZone),
    firstPeriod: addMonths(from.slice(0, 7), -1),
    untilInstant: open ? null : startOfLocalDay(addDays(to, 1), timeZone),
    lastPeriod: open ? null : to.slice(0, 7),
    months: null,
    timeZone,
  };
}

/** The current month so far plus `months` whole months before it, in `timeZone` (FR-02). */
export function exportWindow(now: Date, timeZone: string, months: DataExportMonths): ExportWindow {
  const to = todayInTimeZone(now, timeZone);
  const from = dataExportStart(to, months);
  return {
    from,
    to,
    fromInstant: startOfLocalDay(from, timeZone),
    firstPeriod: addMonths(from.slice(0, 7), -1),
    untilInstant: null,
    lastPeriod: null,
    months,
    timeZone,
  };
}
