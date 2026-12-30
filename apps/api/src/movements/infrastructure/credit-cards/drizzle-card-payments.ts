import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { CardPayments } from '../../../credit-cards/application/ports/card-payments';
import type { CreditCard } from '../../../credit-cards/domain/credit-card';
import type { StatementTotals } from '../../../credit-cards/domain/statement-assignment';
import type { CardReceipts, ReceivedPayment } from '../../../credit-cards/domain/statement-payment';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import { movementCardStatements, movements } from '../db/schema';

/** The movements the card received; `movementCardStatements` must be left-joined. */
function received(scope: AccessScope, card: CreditCard) {
  const cardAccounts = [card.arsAccountId, card.usdAccountId];
  return and(
    scopedTo(scope, { owner: movements.ownerId }),
    or(
      and(eq(movements.type, 'transfer'), inArray(movements.destinationAccountId, cardAccounts)),
      // An exchange pays the USD part only: the USD received is its destination amount.
      and(eq(movements.type, 'exchange'), eq(movements.destinationAccountId, card.usdAccountId)),
      and(
        eq(movements.type, 'adjustment'),
        eq(movementCardStatements.kind, 'payment'),
        inArray(movements.accountId, cardAccounts),
      ),
    ),
  );
}

/**
 * What the card received is the transfers whose destination is one of its linked accounts, plus the
 * exchanges into its USD account and the credits of statements marked as already paid, summed per
 * account and per statement they pay (spec D2). Scoped in the same statement: a scope that is not
 * the owner's matches no rows.
 */
class DrizzleCardPayments implements CardPayments {
  constructor(private readonly db: Database) {}

  async receivedByCard(scope: AccessScope, card: CreditCard): Promise<CardReceipts> {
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
      .where(received(scope, card))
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

  async listByCard(scope: AccessScope, card: CreditCard): Promise<ReceivedPayment[]> {
    const rows = await this.db
      .select({
        id: movements.id,
        type: movements.type,
        accountId: movements.accountId,
        destinationAccountId: movements.destinationAccountId,
        amount: movements.amount,
        destinationAmount: movements.destinationAmount,
        occurredAt: movements.occurredAt,
        period: movementCardStatements.period,
      })
      .from(movements)
      .leftJoin(
        movementCardStatements,
        and(
          eq(movementCardStatements.movementId, movements.id),
          eq(movementCardStatements.cardId, card.id),
        ),
      )
      .where(received(scope, card));
    return rows.map((row) => {
      const settled = row.type === 'adjustment';
      return {
        movementId: row.id,
        kind: settled ? 'settled' : row.type === 'exchange' ? 'exchange' : 'transfer',
        currency: (row.destinationAccountId ?? row.accountId) === card.arsAccountId ? 'ARS' : 'USD',
        amount: row.destinationAmount ?? row.amount,
        period: row.period,
        sourceAccountId: settled ? null : row.accountId,
        sourceAmount: settled ? null : row.amount,
        occurredAt: row.occurredAt,
      };
    });
  }
}

export function createCardPayments(db: Database): CardPayments {
  return new DrizzleCardPayments(db);
}
