import type pg from 'pg';
import { GetIncomeExpenses } from '../../src/reports/application/get-income-expenses';
import { DrizzleFlowReader } from '../../src/reports/infrastructure/db/drizzle-flow-reader';
import { presentIncomeExpenses } from '../../src/reports/infrastructure/http/present-income-expenses';
import type { DatabaseConnection } from '../../src/shared/db/client';
import { newAccount, newCategory, newUserId, readScope } from '../movements/db-fixtures';
import { FakeFilterReader, FakePreferences, FixedClock } from './fakes';
import {
  newCard,
  newGroup,
  newGroupCategory,
  newGroupExpense,
  newInstallmentPurchase,
  newMember,
  newMovementAt,
  newStatement,
} from './flow-fixtures';

export const ZONE = 'America/Argentina/Buenos_Aires';

/** Whole pesos (or dollars) as minor units. */
export const money = (units: number): bigint => BigInt(units) * 100n;
const noon = (day: string): string => `${day}T15:00:00Z`;

type Currency = 'ARS' | 'USD';

async function idOf(pool: pg.Pool, text: string, values: unknown[]): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(text, values);
  const [row] = rows;
  if (!row) throw new Error('The insert returned no row');
  return row.id;
}

/**
 * Ana, with a bank account and a card that closes on the 25th, and Bruno, in one group. Amounts
 * are in whole units and days are Ana's.
 */
export async function groupWorld(connection: DatabaseConnection) {
  const { db, pool } = connection;
  const ana = await newUserId(db, { timeZone: ZONE });
  const bruno = await newUserId(db, { timeZone: ZONE });
  const account = async (owner: string, currency: Currency) =>
    newAccount(pool, owner, false, currency);
  const bank = { ARS: await account(ana, 'ARS'), USD: await account(ana, 'USD') };
  const cardAccounts = { ARS: await account(ana, 'ARS'), USD: await account(ana, 'USD') };
  const card = await newCard(pool, {
    ownerId: ana,
    arsAccountId: cardAccounts.ARS,
    usdAccountId: cardAccounts.USD,
  });
  for (const [period, closing, due] of [
    ['2026-09', '2026-09-25', '2026-10-10'],
    ['2026-10', '2026-10-25', '2026-11-10'],
    ['2026-11', '2026-11-25', '2026-12-10'],
    ['2026-12', '2026-12-25', '2027-01-10'],
    ['2027-01', '2027-01-25', '2027-02-10'],
    ['2027-02', '2027-02-25', '2027-03-10'],
  ] as const) {
    await newStatement(pool, {
      cardId: card,
      ownerId: ana,
      period,
      closingDate: closing,
      dueDate: due,
    });
  }
  const category = await newCategory(pool, ana, 'expense');
  const group = await newGroup(pool);
  const members = {
    ana: await newMember(pool, group, ana),
    bruno: await newMember(pool, group, bruno),
  };
  const groupCategory = await newGroupCategory(pool, group, { name: 'House' });
  const scope = await readScope(ana);

  return {
    ana,
    bruno,
    bank,
    card,
    cardAccounts,
    category,
    group,
    members,
    groupCategory,
    scope,

    /** An expense of the group; `others` is what whoever did not pay owes of it. */
    async expense(fixture: {
      day: string;
      amount: number;
      others: number;
      paidBy?: 'ana' | 'bruno';
      with?: 'bank' | 'card';
      currency?: Currency;
      sentOn?: string;
    }): Promise<{ id: string; movementId: string | null }> {
      const { day, paidBy = 'ana', currency = 'ARS' } = fixture;
      const accounts = fixture.with === 'card' ? cardAccounts : bank;
      const movementId =
        paidBy === 'ana'
          ? await newMovementAt(pool, {
              ownerId: ana,
              accountId: accounts[currency],
              categoryId: category,
              amount: money(fixture.amount),
              occurredAt: noon(day),
            })
          : null;
      const other = paidBy === 'ana' ? 'bruno' : 'ana';
      const id = await newGroupExpense(pool, {
        groupId: group,
        payerMemberId: members[paidBy],
        categoryId: groupCategory,
        amount: money(fixture.amount),
        currency,
        occurredAt: noon(day),
        payerMovementId: movementId,
        shares: [
          { memberId: members[paidBy], amount: money(fixture.amount - fixture.others) },
          { memberId: members[other], amount: money(fixture.others) },
        ],
      });
      await pool.query('update group_expenses set created_at = $2 where id = $1', [
        id,
        noon(fixture.sentOn ?? day),
      ]);
      return { id, movementId };
    },

    /** An installment purchase of equal installments from the statement of `firstPeriod` on. */
    async purchase(fixture: {
      day: string;
      periods: string[];
      installment: number;
      currency?: Currency;
    }): Promise<string> {
      return newInstallmentPurchase(pool, {
        ownerId: ana,
        cardId: card,
        categoryId: category,
        purchasedOn: fixture.day,
        currency: fixture.currency ?? 'ARS',
        installments: fixture.periods.map((period) => ({
          period,
          amount: money(fixture.installment),
        })),
      });
    },

    async sendInstallment(fixture: {
      purchaseId: string;
      number: number;
      amount: number;
      others: number;
      on: string;
      currency?: Currency;
    }): Promise<string> {
      const id = await newGroupExpense(pool, {
        groupId: group,
        payerMemberId: members.ana,
        categoryId: groupCategory,
        amount: money(fixture.amount),
        currency: fixture.currency ?? 'ARS',
        occurredAt: noon(fixture.on),
        shares: [
          { memberId: members.ana, amount: money(fixture.amount - fixture.others) },
          { memberId: members.bruno, amount: money(fixture.others) },
        ],
      });
      await pool.query(
        `update group_expenses set created_at = $2, installment_purchase_id = $3, installment_number = $4
         where id = $1`,
        [id, noon(fixture.on), fixture.purchaseId, fixture.number],
      );
      return id;
    },

    /** A transfer to the card for the statement of `period`; answers its id, to undo it. */
    async payCard(fixture: {
      period: string;
      amount: number;
      on: string;
      currency?: Currency;
      settled?: boolean;
    }): Promise<string> {
      const currency = fixture.currency ?? 'ARS';
      const amount = money(fixture.amount).toString();
      // `settled` is what "mark as paid" records: a credit on the card and no money from a bank.
      const id = fixture.settled
        ? await idOf(
            pool,
            `insert into movements (owner_id, type, account_id, amount, occurred_at)
             values ($1, 'adjustment', $2, $3, $4) returning id`,
            [ana, cardAccounts[currency], amount, noon(fixture.on)],
          )
        : await idOf(
            pool,
            `insert into movements (owner_id, type, account_id, destination_account_id, amount, destination_amount, occurred_at)
             values ($1, 'transfer', $2, $3, $4, $4, $5) returning id`,
            [ana, bank[currency], cardAccounts[currency], amount, noon(fixture.on)],
          );
      await pool.query(
        `insert into movement_card_statements (movement_id, owner_id, card_id, period, kind)
         values ($1, $2, $3, $4, 'payment')`,
        [id, ana, card, fixture.period],
      );
      return id;
    },

    async undo(movementId: string): Promise<void> {
      await pool.query('delete from movements where id = $1', [movementId]);
    },

    /** A payment between the two; into Ana's bank account when she receives it. */
    async pay(fixture: {
      on: string;
      amount: number;
      from?: 'ana' | 'bruno';
      currency?: Currency;
      withoutAccount?: boolean;
      consolidated?: { rate: bigint; legs: Partial<Record<Currency, number>> };
    }): Promise<string> {
      const { from = 'bruno', currency = 'ARS', consolidated } = fixture;
      const named = from === 'bruno' && fixture.withoutAccount !== true;
      const id = await idOf(
        pool,
        `insert into group_settlements (group_id, from_member_id, to_member_id, created_by_member_id,
           currency, amount, occurred_at, receiver_account_id, rate, rate_source)
         values ($1, $2, $3, $2, $4, $5, $6, $7, $8, $9) returning id`,
        [
          group,
          members[from],
          members[from === 'bruno' ? 'ana' : 'bruno'],
          currency,
          money(fixture.amount).toString(),
          noon(fixture.on),
          named ? bank[currency] : null,
          consolidated?.rate.toString() ?? null,
          consolidated === undefined ? null : 'manual',
        ],
      );
      const legs = consolidated?.legs ?? { [currency]: fixture.amount };
      for (const [legCurrency, amount] of Object.entries(legs)) {
        await pool.query(
          'insert into group_settlement_legs (settlement_id, group_id, currency, amount) values ($1, $2, $3, $4)',
          [id, group, legCurrency, money(amount).toString()],
        );
      }
      return id;
    },

    /** The income and expenses report seen on a day, in whole units; only months with anything. */
    async report(
      on: string,
      options: { display?: Currency; accountId?: string; tag?: string } = {},
    ) {
      const clock = new FixedClock(new Date(noon(on)));
      const filters = new FakeFilterReader(
        options.accountId === undefined ? [] : [options.accountId],
        options.tag === undefined ? [] : [options.tag],
      );
      const useCase = new GetIncomeExpenses({
        clock,
        preferences: new FakePreferences({
          displayCurrency: options.display ?? 'ARS',
          defaultRateType: 'mep',
          timeZone: ZONE,
        }),
        filters,
        flows: new DrizzleFlowReader(db, clock),
        present: presentIncomeExpenses,
      });
      const response = await useCase.execute(scope, {
        from: '2026-09-01',
        to: on,
        ...(options.accountId === undefined ? {} : { accountId: options.accountId }),
        ...(options.tag === undefined ? {} : { tag: options.tag }),
      });
      return Object.fromEntries(
        response.months
          .map(({ month, income, expenses, groups }) => {
            const figures = {
              spent: units(expenses),
              paidForOthers: units(groups?.paidForOthers),
              income: units(income) + units(groups?.received),
              returned: units(groups?.returned),
              compensated: units(groups?.compensated),
            };
            return [
              month,
              {
                ...figures,
                net: figures.income + figures.compensated - figures.spent - figures.paidForOthers,
              },
            ] as const;
          })
          .filter(([, figures]) => Object.values(figures).some((value) => value !== 0n)),
      );
    },
  };
}

/** Minor units as whole units; the fixtures never leave cents. */
function units(text = '0'): bigint {
  const amount = BigInt(text);
  if (amount % 100n !== 0n) throw new Error(`${text} has cents`);
  return amount / 100n;
}

export type GroupWorld = Awaited<ReturnType<typeof groupWorld>>;

/** A month of `GroupWorld.report` with everything it does not name at zero. */
export function month(figures: {
  spent?: number;
  paidForOthers?: number;
  income?: number;
  returned?: number;
  compensated?: number;
}) {
  const spent = BigInt(figures.spent ?? 0);
  const paidForOthers = BigInt(figures.paidForOthers ?? 0);
  const income = BigInt(figures.income ?? 0);
  const returned = BigInt(figures.returned ?? 0);
  const compensated = BigInt(figures.compensated ?? 0);
  const net = income + compensated - spent - paidForOthers;
  return { spent, paidForOthers, income, returned, compensated, net };
}
