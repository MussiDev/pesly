import {
  addMonths,
  DATA_EXPORT_MAX_MONTHS,
  dataExportStart,
  monthsBetween,
  REPORT_MAX_MONTHS,
  type DataExportMonths,
} from '@pesly/shared';
import type { DataExportPeriod } from '@/lib/api-client';

/** What the period control holds: whole months, or two dates as typed (possibly empty). */
export type PeriodChoice =
  { kind: 'months'; months: DataExportMonths } | { kind: 'custom'; from: string; to: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Null while the two dates are missing, crossed, too far apart or start after today. */
export function requestedPeriod(choice: PeriodChoice, today: string): DataExportPeriod | null {
  if (choice.kind === 'months') return { months: choice.months };
  const { from, to } = choice;
  if (!DATE.test(from) || !DATE.test(to) || from > to || from > today) return null;
  return monthsBetween(from, to) <= DATA_EXPORT_MAX_MONTHS ? { from, to } : null;
}

export interface PreviewRange {
  from: string;
  to: string;
  /** The chart shows fewer months than the period has. */
  clamped: boolean;
}

/** The part of the period the income and expenses report can draw: its last twelve months. */
export function previewRange(period: DataExportPeriod, today: string): PreviewRange {
  const to = 'months' in period || period.to > today ? today : period.to;
  const from = 'months' in period ? dataExportStart(to, period.months) : period.from;
  const earliest = `${addMonths(to.slice(0, 7), 1 - REPORT_MAX_MONTHS.incomeExpenses)}-01`;
  return from < earliest ? { from: earliest, to, clamped: true } : { from, to, clamped: false };
}
