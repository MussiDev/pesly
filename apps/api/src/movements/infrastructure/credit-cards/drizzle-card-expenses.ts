import { and, asc, eq, gte, inArray, lt } from 'drizzle-orm';
import type {
  CardExpenseRow,
  CardExpenses,
} from '../../../credit-cards/application/ports/card-purchases';
import type { CreditCard } from '../../../credit-cards/domain/credit-card';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import { movementCardStatements, movements } from '../db/schema';

class DrizzleCardExpenses implements CardExpenses {
  constructor(private readonly db: Database) {}

  async list(
    scope: AccessScope,
    card: CreditCard,
    from: Date,
    before: Date,
  ): Promise<CardExpenseRow[]> {
    const rows = await this.db
      .select({
        id: movements.id,
        accountId: movements.accountId,
        amount: movements.amount,
        occurredAt: movements.occurredAt,
        note: movements.note,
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
      .where(
        and(
          scopedTo(scope, { owner: movements.ownerId }),
          eq(movements.type, 'expense'),
          inArray(movements.accountId, [card.arsAccountId, card.usdAccountId]),
          gte(movements.occurredAt, from),
          lt(movements.occurredAt, before),
        ),
      )
      .orderBy(asc(movements.occurredAt), asc(movements.id));
    return rows.map((row) => ({
      id: row.id,
      currency: row.accountId === card.arsAccountId ? 'ARS' : 'USD',
      amount: row.amount,
      occurredAt: row.occurredAt,
      note: row.note,
      billed: row.period !== null,
    }));
  }

  bill(
    scope: AccessScope<'write'>,
    card: CreditCard,
    expense: { id: string; currency: 'ARS' | 'USD' },
    period: string,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: movements.id })
        .from(movements)
        .where(
          and(
            scopedTo(scope, { owner: movements.ownerId }),
            eq(movements.id, expense.id),
            eq(movements.type, 'expense'),
            eq(
              movements.accountId,
              expense.currency === 'ARS' ? card.arsAccountId : card.usdAccountId,
            ),
          ),
        )
        .for('update');
      if (!row) return false;
      const link = { cardId: card.id, period, kind: 'purchase' as const };
      await tx
        .insert(movementCardStatements)
        .values({ movementId: row.id, ownerId: scope.userId, ...link })
        .onConflictDoUpdate({ target: movementCardStatements.movementId, set: link });
      return true;
    });
  }
}

export function createCardExpenses(db: Database): CardExpenses {
  return new DrizzleCardExpenses(db);
}
