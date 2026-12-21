const LOCALE: Record<'en' | 'es', string> = { en: 'en-US', es: 'es-AR' };

/** `YYYY-MM` as a month and year in the active locale, e.g. "October 2026". */
export function formatMonth(month: string, language: 'en' | 'es'): string {
  const [year = 0, index = 1] = month.split('-').map((part) => Number.parseInt(part, 10));
  return new Intl.DateTimeFormat(LOCALE[language], {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, index - 1, 1)));
}
