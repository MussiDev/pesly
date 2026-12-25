import type { StatementResponse } from '@pesly/shared';

export interface StatementRemainder {
  currency: 'ARS' | 'USD';
  amount: bigint;
}

/** What is left to pay of a closed statement, per currency; empty for an open or a paid one. */
export function unpaidRemainders(
  statement: Pick<StatementResponse, 'totals' | 'payments'>,
): StatementRemainder[] {
  const { payments } = statement;
  if (payments === null) return [];
  return (['ARS', 'USD'] as const).flatMap((currency) => {
    const amount = BigInt(statement.totals[currency]) - BigInt(payments[currency].paid);
    return amount > 0n ? [{ currency, amount }] : [];
  });
}
