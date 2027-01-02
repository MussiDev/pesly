import { assignStatement } from '@pesly/shared';

export { assignStatement };

export interface DailyPurchase {
  /** Calendar day in the user's time zone, `YYYY-MM-DD`. */
  day: string;
  currency: 'ARS' | 'USD';
  /** Sum of the day's purchases less refunds, in minor units. */
  amount: bigint;
  /** The statement that billed them, `YYYY-MM`; absent when only the day places them. */
  period?: string;
}

export interface StatementTotals {
  ARS: bigint;
  USD: bigint;
}

interface Closing {
  id: string;
  period: string;
  closingDate: string;
}

/**
 * The statement a purchase is on. The one that billed it wins over its day (banks post some
 * purchases a cycle late); a day without a statement has none.
 */
export function statementOfPurchase<T extends Closing>(
  purchase: Pick<DailyPurchase, 'day' | 'period'>,
  statements: readonly T[],
): T | undefined {
  const billed =
    purchase.period === undefined
      ? undefined
      : statements.find((statement) => statement.period === purchase.period);
  return billed ?? assignStatement(purchase.day, statements);
}

/**
 * Purchases added up per statement id and currency, each on the statement `statementOfPurchase`
 * answers; the ones without a statement are ignored.
 */
export function statementTotals(
  statements: readonly Closing[],
  dailyPurchases: readonly DailyPurchase[],
): Map<string, StatementTotals> {
  const totals = new Map<string, StatementTotals>(
    statements.map((statement) => [statement.id, { ARS: 0n, USD: 0n }]),
  );
  for (const purchase of dailyPurchases) {
    const statement = statementOfPurchase(purchase, statements);
    const total = statement && totals.get(statement.id);
    if (total) total[purchase.currency] += purchase.amount;
  }
  return totals;
}
