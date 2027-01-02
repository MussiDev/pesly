import { eq, inArray, isNull, ne, notExists, notInArray, or, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../../../shared/db/client';
import { groupExpenses, groupMembers, installments, movements } from './foreign-relations';
import type { SharedCardSpending } from './shared-expenses';

/**
 * What "spent" means (P-08), in one place for every read that shows it. Spending is consumption,
 * placed by the date of the purchase:
 * - an expense movement, on any account (a card purchase whether its statement is paid or not);
 * - a whole installment purchase, on its purchase day (the installments are money to pay);
 * - the caller's share of a group expense, never the payment that covered everyone;
 * - less the card refunds.
 * What the caller shares of a card purchase leaves their spending when its statement is paid, not
 * when it is sent (`SharedCardSpending`): until then a purchase in one payment counts whole as the
 * movement it is, and an installment purchase loses the others' part of its paid installments only.
 * Transfers, exchanges, card payments and balance adjustments are not spending.
 */

/**
 * The payer movement of a group expense is left out: the payer's share counts instead, unless it is
 * a card purchase that waits for its statement.
 */
export function notAGroupPayment(
  db: Database,
  { waitingMovementIds }: Pick<SharedCardSpending, 'waitingMovementIds'>,
): SQL | undefined {
  const unlinked = notExists(
    db
      .select({ one: sql`1` })
      .from(groupExpenses)
      .where(eq(groupExpenses.payerMovementId, movements.id)),
  );
  return waitingMovementIds.length === 0
    ? unlinked
    : or(unlinked, inArray(movements.id, [...waitingMovementIds]));
}

/**
 * The shares that count: all but the payer's own of an installment, which is already in the
 * purchase, and of a card purchase that still counts whole.
 */
export function countedShare({
  waitingMovementIds,
}: Pick<SharedCardSpending, 'waitingMovementIds'>): (SQL | undefined)[] {
  return [
    or(
      isNull(groupExpenses.installmentPurchaseId),
      ne(groupExpenses.payerMemberId, groupMembers.id),
    ),
    waitingMovementIds.length === 0
      ? undefined
      : or(
          isNull(groupExpenses.payerMovementId),
          notInArray(groupExpenses.payerMovementId, [...waitingMovementIds]),
        ),
  ];
}

/** What an installment adds to "spent": its amount less the others' part once its statement is paid. */
export function spentOfInstallment({
  paidInstallments,
}: Pick<SharedCardSpending, 'paidInstallments'>): SQL {
  if (paidInstallments.length === 0) return sql`${installments.amount}`;
  const rows = paidInstallments.map(
    ({ purchaseId, number, amount }) =>
      sql`(${purchaseId}::uuid, ${number}::int, ${amount.toString()}::bigint)`,
  );
  return sql`(${installments.amount} - coalesce((
    select shared.amount from (values ${sql.join(rows, sql`, `)}) as shared(purchase_id, number, amount)
    where shared.purchase_id = ${installments.purchaseId} and shared.number = ${installments.number}
  ), 0))`;
}
