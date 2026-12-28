import type { AccountCurrency, AccountType } from './account';

/**
 * The account a new user starts with, so the first expense needs no setup. Its name is data stored
 * once in the user's language, like a default category, which is why it is not in the catalogs.
 */
export const DEFAULT_ACCOUNT = {
  names: { es: 'Efectivo', en: 'Cash' },
  type: 'cash' satisfies AccountType,
  currency: 'ARS' satisfies AccountCurrency,
} as const;
