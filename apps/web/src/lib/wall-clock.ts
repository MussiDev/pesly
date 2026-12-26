/** A wall-clock `YYYY-MM-DDTHH:mm`, or a `YYYY-MM-DD`, shown in the locale and read as-is. */
export function formatWallClock(local: string, locale: string): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(local);
  if (!dateOnly && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return local;
  const date = new Date(dateOnly ? `${local}T00:00Z` : `${local}:00Z`);
  if (Number.isNaN(date.getTime())) return local;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    ...(dateOnly ? {} : { timeStyle: 'short' }),
    timeZone: 'UTC',
  }).format(date);
}
