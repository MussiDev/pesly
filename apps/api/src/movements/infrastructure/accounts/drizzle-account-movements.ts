import { isStatementClosed, todayInTimeZone } from '@pesly/shared';
import { eq, inArray, or, sql } from 'drizzle-orm';
import type { AccountMovements } from '../../../accounts/application/ports/account-movements';
import type { Database } from '../../../shared/db/client';
import { movements } from '../db/schema';

const CHUNK_SIZE = 500;

/**
 * Both sides of a movement count: the source column loses (or gains, for income) `amount`, the
 * destination column of a transfer or exchange gains `destination_amount`. A group settlement
 * that names the account adds its cash when the account owner is the receiving member and
 * subtracts it when they are the paying one (spec 05c D5); it is not a movement, so no movement
 * total changes. A card account also owes the installments its closed statements charged: they are
 * not movements, and without them paying such a statement would leave a credit that does not exist.
 * The installments of the open and later statements are the pending debt, counted apart.
 *
 * UNSCOPED BY DESIGN (see the port): every result is keyed by the ids it was given, and rows of
 * other accounts are never selected.
 */
/** The connection or a transaction of it: the balance read also runs inside the adjuster's lock. */
export type AccountMovementsExecutor = Pick<Database, 'select' | 'execute'>;

class DrizzleAccountMovements implements AccountMovements {
  constructor(
    private readonly db: AccountMovementsExecutor,
    private readonly now: () => Date,
  ) {}

  async sumsByAccount(accountIds: readonly string[]): Promise<ReadonlyMap<string, bigint>> {
    const sums = new Map<string, bigint>();
    for (let start = 0; start < accountIds.length; start += CHUNK_SIZE) {
      const chunk = accountIds.slice(start, start + CHUNK_SIZE);
      // `sum(bigint)` is numeric: cast to text so the exact value reaches BigInt.
      const sources = await this.db
        .select({
          accountId: movements.accountId,
          total: sql<string>`sum(case ${movements.type} when 'income' then ${movements.amount} when 'adjustment' then ${movements.amount} else -${movements.amount} end)::text`,
        })
        .from(movements)
        .where(inArray(movements.accountId, chunk))
        .groupBy(movements.accountId);
      const destinations = await this.db
        .select({
          accountId: movements.destinationAccountId,
          total: sql<string>`sum(${movements.destinationAmount})::text`,
        })
        .from(movements)
        .where(inArray(movements.destinationAccountId, chunk))
        .groupBy(movements.destinationAccountId);
      const settled = await this.db.execute<{ account_id: string; total: string }>(sql`
        select account_id, sum(
          case when account_member_id = to_member_id then amount
               when account_member_id = from_member_id then -amount
               else 0 end)::text as total
        from group_settlements
        where account_id in (${sql.join(
          chunk.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
        group by account_id`);
      const billed = await this.db.execute<{
        account_id: string;
        closing_date: string;
        time_zone: string;
        total: string;
      }>(sql`
        select account_id, closing_date::text, time_zone, sum(amount)::text as total
        from (
          select case p.currency when 'ARS' then c.ars_account_id else c.usd_account_id end
                   as account_id, s.closing_date, u.time_zone, i.amount
          from installments i
          join installment_purchases p on p.id = i.purchase_id and p.owner_id = i.owner_id
          join credit_cards c on c.id = p.card_id and c.owner_id = p.owner_id
          join credit_card_statements s
            on s.card_id = c.id and s.owner_id = c.owner_id and s.period = i.period
          join users u on u.id = c.owner_id
          -- No zone is more than a day ahead of UTC; the exact day is compared below.
          where s.closing_date <= ${this.now().toISOString()}::timestamptz::date + 1
        ) owed
        where account_id in (${sql.join(
          chunk.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
        group by account_id, closing_date, time_zone`);
      const now = this.now();
      for (const row of sources) addTo(sums, row.accountId, BigInt(row.total));
      for (const row of destinations) {
        // The filter above excludes null destinations, so this guard only narrows the type.
        if (row.accountId !== null) addTo(sums, row.accountId, BigInt(row.total));
      }
      for (const row of settled.rows) addTo(sums, row.account_id, BigInt(row.total));
      for (const row of billed.rows) {
        if (!isStatementClosed(row.closing_date, todayInTimeZone(now, row.time_zone))) continue;
        addTo(sums, row.account_id, -BigInt(row.total));
      }
    }
    return sums;
  }

  async hasMovements(accountId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ one: sql<number>`1` })
      .from(movements)
      .where(or(eq(movements.accountId, accountId), eq(movements.destinationAccountId, accountId)))
      .limit(1);
    if (row !== undefined) return true;
    // Read as SQL: `request-path.test.ts` keeps this module off other modules' persistence files.
    const settlements = await this.db.execute(
      sql`select 1 from group_settlements where account_id = ${accountId}::uuid limit 1`,
    );
    return settlements.rows.length > 0;
  }
}

function addTo(sums: Map<string, bigint>, accountId: string, amount: bigint): void {
  sums.set(accountId, (sums.get(accountId) ?? 0n) + amount);
}

/** `now` tells which card statements are closed; only a test passes its own. */
export function createAccountMovements(
  db: AccountMovementsExecutor,
  now: () => Date = () => new Date(),
): AccountMovements {
  return new DrizzleAccountMovements(db, now);
}
