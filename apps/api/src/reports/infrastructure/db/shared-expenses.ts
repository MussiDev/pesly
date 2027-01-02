import { dateInTimeZone, GROUP_RULE_START, localDayBounds, todayInTimeZone } from '@pesly/shared';
import { sql, type SQL } from 'drizzle-orm';
import {
  DrizzleCreditCardRepository,
  DrizzleInstallmentRepository,
  paidStatements,
  statementOfPurchase,
} from '../../../credit-cards';
import { createCardPayments } from '../../../movements/infrastructure/credit-cards/drizzle-card-payments';
import { createCardPurchases } from '../../../movements/infrastructure/credit-cards/drizzle-card-purchases';
import { assertIssuedScope, type AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import type { Clock } from '../../application/ports/clock';
import type { FlowCurrency } from '../../domain/conversion';
import {
  groupPaymentLines,
  type GroupLine,
  type LedgerEntry,
  type OpeningBalance,
} from '../../domain/group-lines';
import { followsGroupRule, paidForOthersAt } from '../../domain/group-rule';

/** One installment whose others' part left the caller's spending. */
export interface SharedInstallment {
  purchaseId: string;
  number: number;
  /** The others' part. */
  amount: bigint;
}

/** What the card purchases the caller shares take out of "spent", and what still waits. */
export interface SharedCardSpending {
  /**
   * Payer movements that count whole, as if they had not been sent: their statement is not paid
   * yet, so the caller's share does not replace them.
   */
  waitingMovementIds: readonly string[];
  /** Sent installments whose statement is paid. */
  paidInstallments: readonly SharedInstallment[];
}

interface ExpenseRow extends Record<string, unknown> {
  id: string;
  member_id: string;
  is_payer: boolean;
  currency: FlowCurrency;
  amount: string;
  share: string;
  occurred_at: string;
  created_at: string;
  movement_id: string | null;
  rate: string | null;
  card_id: string | null;
  billed_period: string | null;
  purchase_id: string | null;
  installment_number: number | null;
  installment_period: string | null;
}

const isoText = (column: SQL): SQL =>
  sql`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/**
 * The group expenses the caller paid or has a part of, reached only through their member rows,
 * with the card that paid them. `e` is the expense and `me` the caller's member row.
 */
function sharedExpenses(userId: string, where: SQL): SQL {
  return sql`
    select e.id, me.id as member_id, e.payer_member_id = me.id as is_payer, e.currency,
           e.amount::text as amount, coalesce(s.amount, 0)::text as share,
           ${isoText(sql`e.occurred_at`)} as occurred_at, ${isoText(sql`e.created_at`)} as created_at,
           m.id as movement_id, m.rate::text as rate, coalesce(c.id, p.card_id) as card_id,
           l.period as billed_period,
           e.installment_purchase_id as purchase_id, e.installment_number, i.period as installment_period
    from group_members me
    join group_expenses e on e.group_id = me.group_id
    left join group_expense_shares s on s.expense_id = e.id and s.member_id = me.id
    left join movements m on m.id = e.payer_movement_id and m.owner_id = me.user_id
      and e.payer_member_id = me.id
    left join credit_cards c on c.owner_id = m.owner_id
      and m.account_id in (c.ars_account_id, c.usd_account_id)
    left join movement_card_statements l on l.movement_id = m.id and l.card_id = c.id
    left join installment_purchases p on p.id = e.installment_purchase_id and p.owner_id = me.user_id
      and e.payer_member_id = me.id
    left join installments i on i.purchase_id = p.id and i.number = e.installment_number
    where me.user_id = ${userId}::uuid and ${where}`;
}

const isParty = sql`(e.payer_member_id = me.id or s.amount > 0)`;

/** What could follow the new rule; `followsGroupRule` decides, so the decision is in one place. */
const mayFollowRule = (start: string): SQL => sql`(e.installment_purchase_id is not null
  or e.occurred_at >= ${start}::timestamptz or e.created_at >= ${start}::timestamptz)`;

/** Reads in flight of one request: the reads of a screen run together and need the same answer. */
const inFlight = new WeakMap<AccessScope, { db: Database; answer: Promise<CardExpenses> }>();

interface CardExpenses {
  /** When the statement of each shared card expense was paid, by expense; null while it is not. */
  paidAt: ReadonlyMap<string, Date | null>;
  spending: SharedCardSpending;
}

export class SharedExpenseReader {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock = { now: () => new Date() },
  ) {}

  async cardSpending(scope: AccessScope): Promise<SharedCardSpending> {
    return (await this.cardExpenses(scope)).spending;
  }

  /** The group lines of the caller from the start of the rule, in no particular order. */
  async groupLines(scope: AccessScope): Promise<GroupLine[]> {
    assertIssuedScope(scope);
    // Together and first, so a screen that also asks for the card spending reads it once.
    const [timeZone, { paidAt }] = await Promise.all([
      this.timeZoneOf(scope.userId),
      this.cardExpenses(scope),
    ]);
    const start = localDayBounds(GROUP_RULE_START, GROUP_RULE_START, timeZone).from;
    const startText = start.toISOString();
    const [rows, openings, payments] = await Promise.all([
      this.expenses(scope.userId, sql`${isParty} and ${mayFollowRule(startText)}`),
      this.openings(scope.userId, startText),
      this.payments(scope.userId, startText),
    ]);

    const lines: GroupLine[] = [];
    const entries: LedgerEntry[] = [...payments];
    for (const row of rows) {
      const share = BigInt(row.share);
      const others = BigInt(row.amount) - share;
      const sentAt = new Date(row.created_at);
      const occurredAt = new Date(row.occurred_at);
      // An older purchase sent afterwards changes the group on the day it is sent.
      const at = occurredAt < start ? sentAt : occurredAt;
      if (!this.followsRule(row, timeZone)) {
        // Before the rule: it is part of what was open when the rule started.
        openings.push({
          memberId: row.member_id,
          currency: row.currency,
          balance: row.is_payer ? others : -share,
        });
        continue;
      }
      entries.push({
        kind: 'expense',
        memberId: row.member_id,
        at,
        currency: row.currency,
        owedToMember: row.is_payer ? others : 0n,
        owedByMember: row.is_payer ? 0n : share,
      });
      if (!row.is_payer || others === 0n) continue;
      const paid = paidAt.get(row.id);
      // `undefined` is not a card expense: the money went out on its own date.
      if (paid === null) continue;
      lines.push({
        kind: 'paid_for_others',
        at: paid === undefined ? at : paidForOthersAt(paid, sentAt, start),
        currency: row.currency,
        rate: row.rate === null ? null : BigInt(row.rate),
        amount: others,
        accountId: null,
        paymentId: null,
      });
    }
    return [...lines, ...groupPaymentLines(totalOpenings(openings), entries)];
  }

  private cardExpenses(scope: AccessScope): Promise<CardExpenses> {
    const running = inFlight.get(scope);
    if (running?.db === this.db) return running.answer;
    const answer = this.readCardExpenses(scope).finally(() => inFlight.delete(scope));
    inFlight.set(scope, { db: this.db, answer });
    return answer;
  }

  private async readCardExpenses(scope: AccessScope): Promise<CardExpenses> {
    assertIssuedScope(scope);
    // A day before the start in any zone: the exact day is checked below, in the caller's.
    const around = new Date(Date.parse(`${GROUP_RULE_START}T00:00:00Z`) - DAY_MS).toISOString();
    const rows = await this.expenses(
      scope.userId,
      sql`e.payer_member_id = me.id and (c.id is not null or p.id is not null)
        and ${mayFollowRule(around)}`,
    );
    const paidAt = new Map<string, Date | null>();
    const waitingMovementIds: string[] = [];
    const paidInstallments: SharedInstallment[] = [];
    if (rows.length === 0) return { paidAt, spending: { waitingMovementIds, paidInstallments } };

    const timeZone = await this.timeZoneOf(scope.userId);
    const following = rows.filter((row) => this.followsRule(row, timeZone));
    const cardIds = [...new Set(following.flatMap(({ card_id }) => card_id ?? []))];
    const today = todayInTimeZone(this.clock.now(), timeZone);
    const cards = new DrizzleCreditCardRepository(this.db);
    const deps = {
      cards,
      purchases: createCardPurchases(this.db),
      installments: new DrizzleInstallmentRepository(this.db),
      cardPayments: createCardPayments(this.db),
    };
    const byCard = new Map(
      await Promise.all(
        cardIds.map(async (cardId) => {
          const card = await cards.findById(scope, cardId);
          const statements =
            card === null ? [] : await paidStatements(deps, scope, card, timeZone, today);
          return [cardId, statements] as const;
        }),
      ),
    );
    for (const row of following) {
      const statements = byCard.get(row.card_id ?? '') ?? [];
      const statement =
        row.purchase_id === null
          ? statementOfPurchase(
              {
                day: dateInTimeZone(new Date(row.occurred_at), timeZone),
                ...(row.billed_period === null ? {} : { period: row.billed_period }),
              },
              statements,
            )
          : statements.find(({ period }) => period === row.installment_period);
      const paid = statement?.paidAt[row.currency] ?? null;
      paidAt.set(row.id, paid);
      if (row.purchase_id !== null && row.installment_number !== null) {
        if (paid !== null) {
          paidInstallments.push({
            purchaseId: row.purchase_id,
            number: row.installment_number,
            amount: BigInt(row.amount) - BigInt(row.share),
          });
        }
      } else if (paid === null && row.movement_id !== null) {
        waitingMovementIds.push(row.movement_id);
      }
    }
    return { paidAt, spending: { waitingMovementIds, paidInstallments } };
  }

  private followsRule(row: ExpenseRow, timeZone: string): boolean {
    return followsGroupRule({
      occurredOn: dateInTimeZone(new Date(row.occurred_at), timeZone),
      sentOn: dateInTimeZone(new Date(row.created_at), timeZone),
      paidWithCard: row.purchase_id !== null || row.card_id !== null,
    });
  }

  private async timeZoneOf(userId: string): Promise<string> {
    const { rows } = await this.db.execute<{ time_zone: string }>(
      sql`select time_zone from users where id = ${userId}::uuid`,
    );
    const [row] = rows;
    if (!row) throw new Error('The caller has no user row');
    return row.time_zone;
  }

  private async expenses(userId: string, where: SQL): Promise<ExpenseRow[]> {
    return (await this.db.execute<ExpenseRow>(sharedExpenses(userId, where))).rows;
  }

  /** What each group owed the caller at the start, without the expenses read one by one. */
  private async openings(userId: string, start: string): Promise<OpeningBalance[]> {
    const { rows } = await this.db.execute<{
      member_id: string;
      currency: FlowCurrency;
      balance: string;
    }>(sql`
      select member_id, currency, sum(amount)::text as balance from (
        select me.id as member_id, e.currency,
               case when e.payer_member_id = me.id then e.amount else 0 end - coalesce(s.amount, 0) as amount
        from group_members me
        join group_expenses e on e.group_id = me.group_id
        left join group_expense_shares s on s.expense_id = e.id and s.member_id = me.id
        where me.user_id = ${userId}::uuid and ${isParty} and not ${mayFollowRule(start)}
        union all
        select me.id, l.currency, case when t.from_member_id = me.id then l.amount else -l.amount end
        from group_members me
        join group_settlements t on t.group_id = me.group_id and me.id in (t.from_member_id, t.to_member_id)
        join group_settlement_legs l on l.settlement_id = t.id
        where me.user_id = ${userId}::uuid and t.occurred_at < ${start}::timestamptz
      ) before
      group by 1, 2`);
    return rows.map((row) => ({
      memberId: row.member_id,
      currency: row.currency,
      balance: BigInt(row.balance),
    }));
  }

  /** The payments the caller received or made from the start on, oldest first. */
  private async payments(userId: string, start: string): Promise<LedgerEntry[]> {
    const { rows } = await this.db.execute<{
      id: string;
      member_id: string;
      received: boolean;
      occurred_at: string;
      currency: FlowCurrency;
      cash: string;
      rate: string | null;
      account_id: string | null;
      legs: { currency: FlowCurrency; amount: string }[];
    }>(sql`
      select t.id, me.id as member_id, t.to_member_id = me.id as received,
             ${isoText(sql`t.occurred_at`)} as occurred_at, t.currency, t.amount::text as cash,
             t.rate::text as rate,
             case when t.to_member_id = me.id then coalesce(
               t.receiver_account_id, case when t.account_member_id = me.id then t.account_id end
             ) end as account_id,
             (select coalesce(json_agg(json_build_object('currency', l.currency, 'amount', l.amount::text)), '[]')
                from group_settlement_legs l where l.settlement_id = t.id) as legs
      from group_members me
      join group_settlements t on t.group_id = me.group_id and me.id in (t.from_member_id, t.to_member_id)
      where me.user_id = ${userId}::uuid and t.occurred_at >= ${start}::timestamptz
      order by t.occurred_at, t.created_at, t.id`);
    return rows.map((row) => ({
      kind: 'payment',
      id: row.id,
      memberId: row.member_id,
      received: row.received,
      at: new Date(row.occurred_at),
      currency: row.currency,
      cash: BigInt(row.cash),
      rate: row.rate === null ? null : BigInt(row.rate),
      legs: row.legs.map(({ currency, amount }) => ({ currency, amount: BigInt(amount) })),
      accountId: row.account_id,
    }));
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** One balance per member row and currency: what was old is netted before the rule starts. */
function totalOpenings(openings: readonly OpeningBalance[]): OpeningBalance[] {
  const totals = new Map<string, OpeningBalance>();
  for (const opening of openings) {
    const key = `${opening.memberId}|${opening.currency}`;
    const known = totals.get(key);
    if (known) known.balance += opening.balance;
    else totals.set(key, { ...opening });
  }
  return [...totals.values()];
}
