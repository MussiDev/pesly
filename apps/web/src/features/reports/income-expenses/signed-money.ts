import type { Locale } from '@/i18n/routing';
import { formatMoney as formatPlainMoney } from '@pesly/shared';
import { HIDDEN_AMOUNT, type MoneyFormatter } from '@/lib/hidden-amounts';

const MINUS = '−';

/** Money with an explicit sign: plus above zero, a true minus below it, none at zero. */
export function signedMoney(
  amount: bigint,
  currency: 'ARS' | 'USD',
  locale: Locale,
  formatMoney: MoneyFormatter = formatPlainMoney,
): string {
  const magnitude = formatMoney(amount < 0n ? -amount : amount, currency, locale);
  // A sign would tell whether the hidden figure is good or bad.
  if (amount === 0n || magnitude === HIDDEN_AMOUNT) return magnitude;
  return amount > 0n ? `+${magnitude}` : `${MINUS}${magnitude}`;
}
