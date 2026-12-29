import type { AccountCurrency } from '@pesly/shared';

/** Minor-unit strings per currency, as the API sends the account totals. */
export type CurrencyTotals = Partial<Record<AccountCurrency, string>>;

/** A minor-unit string as `bigint`; `undefined` for a malformed one, never a throw. */
export function parseMinor(value: string | undefined): bigint | undefined {
  return value !== undefined && /^-?\d+$/.test(value) ? BigInt(value) : undefined;
}
