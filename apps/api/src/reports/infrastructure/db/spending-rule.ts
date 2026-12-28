import { eq, notExists, sql } from 'drizzle-orm';
import type { Database } from '../../../shared/db/client';
import { groupExpenses, movements } from './foreign-relations';

/**
 * What "spent" means (P-08), in one place for every read that shows it. Spending is consumption,
 * placed by the date of the purchase:
 * - an expense movement, on any account (a card purchase whether its statement is paid or not);
 * - a whole installment purchase, on its purchase day (the installments are money to pay);
 * - the caller's share of a group expense, never the payment that covered everyone;
 * - less the card refunds.
 * Transfers, exchanges, card payments and balance adjustments are not spending.
 */

/** The payer movement of a group expense is left out: the payer's share counts instead. */
export const notAGroupPayment = (db: Database) =>
  notExists(
    db
      .select({ one: sql`1` })
      .from(groupExpenses)
      .where(eq(groupExpenses.payerMovementId, movements.id)),
  );
