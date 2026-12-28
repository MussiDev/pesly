import type { AccountCurrency } from '@pesly/shared';

export type CurrencyAmounts = Record<AccountCurrency, bigint>;

export interface InstallmentDebtRow {
  /** The month of the purchase, `YYYY-MM`. */
  purchaseMonth: string;
  currency: string;
  sum: bigint;
}

export interface DebtPoint {
  /** `YYYY-MM-DD`. */
  date: string;
  /** `YYYY-MM`. */
  month: string;
}

function emptyAmounts(): CurrencyAmounts {
  return { ARS: 0n, USD: 0n };
}

function isCurrency(value: string): value is AccountCurrency {
  return value === 'ARS' || value === 'USD';
}

/**
 * The installments to subtract at each point: all those of the purchases made by the point's month,
 * whether or not their statement has closed. What was paid of them is in the card account balance.
 */
export function installmentDebt(
  rows: readonly InstallmentDebtRow[],
  points: readonly DebtPoint[],
): Map<string, CurrencyAmounts> {
  const items = rows.map((row) => {
    if (!isCurrency(row.currency))
      throw new Error(`Invalid installment currency "${row.currency}"`);
    return { purchaseMonth: row.purchaseMonth, currency: row.currency, sum: row.sum };
  });

  const debt = new Map<string, CurrencyAmounts>();
  for (const point of points) {
    const amounts = emptyAmounts();
    for (const item of items) {
      if (item.purchaseMonth <= point.month) amounts[item.currency] += item.sum;
    }
    debt.set(point.date, amounts);
  }
  return debt;
}
