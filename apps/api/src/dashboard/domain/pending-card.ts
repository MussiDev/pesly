import type { DueStatement } from './agenda';

export interface PendingCard {
  /** Never added across currencies, so no rate is guessed. */
  amounts: { ars: bigint; usd: bigint };
  /** The earliest due date among the statements included. */
  nextDueDate: string | null;
}

/**
 * What is still owed on the statements due between `from` and `to` (both `YYYY-MM-DD`), closed or
 * open. It is money to pay, apart from what was spent (P-08). A credit in one currency of a
 * statement does not pay for the other.
 */
export function pendingCardOf(
  statements: readonly DueStatement[],
  from: string,
  to: string,
): PendingCard {
  const amounts = { ars: 0n, usd: 0n };
  let nextDueDate: string | null = null;
  for (const { dueDate, owed } of statements) {
    if (dueDate < from || dueDate > to || (owed.ARS <= 0n && owed.USD <= 0n)) continue;
    if (owed.ARS > 0n) amounts.ars += owed.ARS;
    if (owed.USD > 0n) amounts.usd += owed.USD;
    if (nextDueDate === null || dueDate < nextDueDate) nextDueDate = dueDate;
  }
  return { amounts, nextDueDate };
}
