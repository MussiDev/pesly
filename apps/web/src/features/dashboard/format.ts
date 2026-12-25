import type { Locale } from '@/i18n/routing';

const NUMBER_LOCALE: Record<Locale, string> = { en: 'en-US', es: 'es-AR' };

/** A whole number with the locale's grouping; never a float. */
export function formatCount(count: number, locale: Locale): string {
  return new Intl.NumberFormat(NUMBER_LOCALE[locale], { maximumFractionDigits: 0 }).format(count);
}

/** A whole-number percent, for example "60%". */
export function formatWholePercent(percent: number, locale: Locale): string {
  return `${formatCount(percent, locale)}%`;
}
