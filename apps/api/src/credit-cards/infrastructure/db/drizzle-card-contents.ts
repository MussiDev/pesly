import { sql, type SQL } from 'drizzle-orm';
import { assertIssuedScope, type AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import type {
  CardContents,
  CardContentsRange,
  CardContentsSummary,
} from '../../application/ports/card-contents';
import type { CreditCard } from '../../domain/credit-card';

const isCardAccount = (column: SQL, card: CreditCard): SQL =>
  sql`${column} in (${card.arsAccountId}::uuid, ${card.usdAccountId}::uuid)`;

const instant = (value: Date): SQL => sql`${value.toISOString()}::timestamptz`;

/**
 * The movements of the card in the range, each with whether a group expense hangs from it. Read as
 * SQL: the tables of other modules are not imported here.
 */
function movementsInRange(owner: string, card: CreditCard, range: CardContentsRange | null): SQL {
  const incoming = isCardAccount(sql`m.destination_account_id`, card);
  const within =
    range === null
      ? sql`true`
      : sql`case
          when l.period is not null then l.period >= ${range.period}::text
          when ${incoming} then m.occurred_at >= ${instant(range.paymentsFrom)}
          else m.occurred_at >= ${instant(range.purchasesFrom)}
        end`;
  return sql`
    select m.id, m.type, m.account_id, m.destination_account_id, m.amount, m.destination_amount,
           coalesce(${incoming}, false) as incoming,
           exists (select 1 from group_expenses g where g.payer_movement_id = m.id) as shared
    from movements m
    left join movement_card_statements l on l.movement_id = m.id and l.card_id = ${card.id}::uuid
    where m.owner_id = ${owner}::uuid
      and (${isCardAccount(sql`m.account_id`, card)} or ${incoming})
      and ${within}`;
}

/** The installment purchases with no installment before the range. */
function purchasesInRange(owner: string, card: CreditCard, range: CardContentsRange | null): SQL {
  const startsInRange =
    range === null
      ? sql`true`
      : sql`not exists (
          select 1 from installments i where i.purchase_id = p.id and i.period < ${range.period}::text
        )`;
  return sql`
    select p.id from installment_purchases p
    where p.owner_id = ${owner}::uuid and p.card_id = ${card.id}::uuid and ${startsInRange}`;
}

interface CountsRow extends Record<string, unknown> {
  expenses: number;
  payments: number;
  adjustments: number;
  shared: number;
  purchases: number;
}

interface ChangeRow extends Record<string, unknown> {
  id: string;
  name: string;
  currency: 'ARS' | 'USD';
  change: string;
}

export class DrizzleCardContents implements CardContents {
  constructor(private readonly db: Database) {}

  async summarize(
    scope: AccessScope,
    card: CreditCard,
    range: CardContentsRange | null,
  ): Promise<CardContentsSummary> {
    assertIssuedScope(scope);
    const inRange = movementsInRange(scope.userId, card, range);
    const counts = await this.db.execute<CountsRow>(sql`
      with r as (${inRange})
      select
        count(*) filter (where not shared and type = 'expense')::int as expenses,
        count(*) filter (where not shared and incoming)::int as payments,
        count(*) filter (where not shared and not incoming and type <> 'expense')::int as adjustments,
        count(*) filter (where shared)::int as shared,
        (select count(*) from (${purchasesInRange(scope.userId, card, range)}) q)::int as purchases
      from r`);
    // Deleting a movement gives the source back what left it and takes from the destination.
    const changes = await this.db.execute<ChangeRow>(sql`
      with r as (${inRange}),
      effects as (
        select account_id as id, amount as change from r
        where not shared and destination_account_id is not null
        union all
        select destination_account_id, -destination_amount from r
        where not shared and destination_account_id is not null
      )
      select a.id, a.name, a.currency, sum(e.change)::text as change
      from effects e join accounts a on a.id = e.id and a.owner_id = ${scope.userId}::uuid
      where not ${isCardAccount(sql`a.id`, card)}
      group by a.id, a.name, a.currency
      having sum(e.change) <> 0
      order by a.name, a.id`);
    const row = counts.rows[0];
    if (!row) throw new Error('The card contents count returned no row');
    return {
      expenses: row.expenses,
      installmentPurchases: row.purchases,
      payments: row.payments,
      adjustments: row.adjustments,
      keptGroupExpenses: row.shared,
      accounts: changes.rows.map((change) => ({
        accountId: change.id,
        name: change.name,
        currency: change.currency,
        change: BigInt(change.change),
      })),
    };
  }

  async erase(
    scope: AccessScope<'write'>,
    card: CreditCard,
    range: CardContentsRange | null,
    today: string,
  ): Promise<void> {
    assertIssuedScope(scope);
    const owner = scope.userId;
    const own = sql`owner_id = ${owner}::uuid and card_id = ${card.id}::uuid`;
    const inPeriod = range === null ? sql`true` : sql`period >= ${range.period}::text`;
    await this.db.transaction(async (tx) => {
      // Two restarts, or a restart and a deletion, queue here.
      await tx.execute(sql`
        select 1 from credit_cards
        where id = ${card.id}::uuid and owner_id = ${owner}::uuid for update`);
      await tx.execute(sql`
        delete from movements where owner_id = ${owner}::uuid and id in (
          select id from (${movementsInRange(owner, card, range)}) r where not shared
        )`);
      // The group expenses that stay name no statement any more: it is being deleted.
      await tx.execute(sql`delete from movement_card_statements where ${own} and ${inPeriod}`);
      await tx.execute(sql`
        delete from installment_purchases where owner_id = ${owner}::uuid
          and id in (${purchasesInRange(owner, card, range)})`);
      // A line that names no statement could be of the range: forgetting it only means that a
      // later import of its file offers it as a possible duplicate instead of skipping it.
      await tx.execute(sql`
        delete from card_statement_import_lines
        where ${own} and (${inPeriod} or period is null)`);
      await tx.execute(sql`delete from card_automatic_debits where ${own} and ${inPeriod}`);
      await tx.execute(sql`delete from credit_card_statements where ${own} and ${inPeriod}`);
      // Otherwise the job would settle the overdue statements at zero before they are loaded again.
      await tx.execute(sql`
        update credit_cards set
          debit_ars_linked_on = case when debit_ars_account_id is null then null else ${today}::date end,
          debit_usd_linked_on = case when debit_usd_account_id is null then null else ${today}::date end,
          updated_at = now()
        where id = ${card.id}::uuid and owner_id = ${owner}::uuid`);
    });
  }
}
