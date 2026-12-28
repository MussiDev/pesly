import type { StatementResponse } from './credit-card';

/**
 * What a card owes in one currency, in minor units: the installments of statements not yet closed,
 * minus the balance of its account, which holds everything else (single purchases and closed
 * installments negative, payments positive). Negative means the card is in credit.
 */
export function cardDebt(pendingInstallments: bigint, balance: bigint): bigint {
  return pendingInstallments - balance;
}

export interface NextStatementDue {
  period: string;
  /** `YYYY-MM-DD`. */
  dueDate: string;
  ARS: bigint;
  USD: bigint;
}

function leftToPay(statement: StatementResponse, currency: 'ARS' | 'USD'): bigint {
  const left =
    BigInt(statement.totals[currency] ?? '0') - BigInt(statement.payments?.[currency].paid ?? '0');
  return left > 0n ? left : 0n;
}

/**
 * The statement to pay next: the oldest one with something left, or else the open one. `statements`
 * come newest first, as the API lists them; `null` when none has anything to pay.
 */
export function nextStatementDue(
  statements: readonly StatementResponse[],
): NextStatementDue | null {
  for (const statement of [...statements].reverse()) {
    const ARS = leftToPay(statement, 'ARS');
    const USD = leftToPay(statement, 'USD');
    if (ARS > 0n || USD > 0n) {
      return { period: statement.period, dueDate: statement.dueDate, ARS, USD };
    }
  }
  return null;
}
