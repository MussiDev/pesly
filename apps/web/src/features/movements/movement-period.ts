import { instantToZonedLocal } from '@pesly/shared';
import type { MovementFilterValues } from './movement-filters-state';

/** A period the summary offers: the whole history or one calendar month (`YYYY-MM`). */
export type ChosenPeriod = { kind: 'all' } | { kind: 'month'; month: string };
/** `custom` is any other pair of dates typed in the filters. */
export type MovementPeriod = ChosenPeriod | { kind: 'custom' };

const FIRST_DAY = /^(\d{4}-\d{2})-01$/;

/** The last day of a `YYYY-MM` month; UTC arithmetic on a date with no time of day has no DST. */
function lastDayOf(month: string): string {
  const year = Number.parseInt(month.slice(0, 4), 10);
  const monthIndex = Number.parseInt(month.slice(5, 7), 10);
  return new Date(Date.UTC(year, monthIndex, 0)).toISOString().slice(0, 10);
}

/** The `from` and `to` filters of a period, as local days of the user's calendar. */
export function periodRange(period: ChosenPeriod): Pick<MovementFilterValues, 'from' | 'to'> {
  if (period.kind === 'all') return { from: undefined, to: undefined };
  return { from: `${period.month}-01`, to: lastDayOf(period.month) };
}

/** Which period the dates of `filters` are: none, one whole month, or `custom`. */
export function periodOf(filters: MovementFilterValues): MovementPeriod {
  if (filters.from === undefined && filters.to === undefined) return { kind: 'all' };
  const month = filters.from === undefined ? undefined : FIRST_DAY.exec(filters.from)?.[1];
  if (month !== undefined && filters.to === lastDayOf(month)) return { kind: 'month', month };
  return { kind: 'custom' };
}

/**
 * The address of the list that has a movement of that date in view: the list opens on the current
 * month, so any other one has to be named.
 */
export function listAddressFor(occurredAt: string, timeZone: string, now: Date): string {
  const monthOf = (instant: Date) => instantToZonedLocal(instant, timeZone).slice(0, 7);
  const month = monthOf(new Date(occurredAt));
  if (month === monthOf(now)) return '/movements';
  return `/movements?from=${month}-01&to=${lastDayOf(month)}`;
}
