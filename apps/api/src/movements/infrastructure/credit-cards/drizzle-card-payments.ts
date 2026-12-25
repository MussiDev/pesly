import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { CardPayments } from '../../../credit-cards/application/ports/card-payments';
import type { CreditCard } from '../../../credit-cards/domain/credit-card';
import type { StatementTotals } from '../../../credit-cards/domain/statement-assignment';
import type { CardReceipts } from '../../../credit-cards/domain/statement-payment';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import { movementCardStatements, movements } from '../db/schema';

/**
 * What the card received is the transfers whose destination is one of its linked accounts, plus the
 * exchanges into its USD account and the credits of statements marked as already paid, summed per
 * account and per statement they pay (spec D2). Scoped in the same statement: a scope that is not
 * the owner's matches no rows.
 */
class DrizzleCardPayments implements CardPayments {
  constructor(private readonly db: Database) {}

  async receivedByCard(scope: AccessScope, card: CreditCard): Promise<CardReceipts> {
    const cardAccounts = [card.arsAccountId, card.usdAccountId];
    const accountId = sql<string>`coalesce(${movements.destinationAccountId}, ${movements.accountId})`;
    const rows = await this.db
      .select({
        accountId,
        period: movementCardStatements.period,
        // `sum(bigint)` is numeric: cast to text so the exact value reaches BigInt.
        total: sql<string>`sum(coalesce(${movements.destinationAmount}, ${movements.amount}))::text`,
      })
      .from(movements)
      .leftJoin(
        movementCardStatements,
        and(
          eq(movementCardStatements.movementId, movements.id),
          eq(movementCardStatements.cardId, card.id),
        ),
      )
      .where(
        and(
          scopedTo(scope, { owner: movements.ownerId }),
          or(
            and(
              eq(movements.type, 'transfer'),
              inArray(movements.destinationAccountId, cardAccounts),
            ),
            // An exchange pays the USD part only: the USD received is its destination amount.
            and(
              eq(movements.type, 'exchange'),
              eq(movements.destinationAccountId, card.usdAccountId),
            ),
            and(
              eq(movements.type, 'adjustment'),
              eq(movementCardStatements.kind, 'payment'),
              inArray(movements.accountId, cardAccounts),
            ),
          ),
        ),
      )
      .groupBy(sql`1, 2`);
    const unassigned: StatementTotals = { ARS: 0n, USD: 0n };
    const byPeriod = new Map<string, StatementTotals>();
    for (const row of rows) {
      let totals = unassigned;
      if (row.period !== null) {
        totals = byPeriod.get(row.period) ?? { ARS: 0n, USD: 0n };
        byPeriod.set(row.period, totals);
      }
      totals[row.accountId === card.arsAccountId ? 'ARS' : 'USD'] += BigInt(row.total);
    }
    return { unassigned, byPeriod };
  }
}

export function createCardPayments(db: Database): CardPayments {
  return new DrizzleCardPayments(db);
}
