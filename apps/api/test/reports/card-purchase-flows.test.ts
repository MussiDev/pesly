import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GetExpensesByCategory } from '../../src/reports/application/get-expenses-by-category';
import { GetIncomeExpenses } from '../../src/reports/application/get-income-expenses';
import { DrizzleFlowReader } from '../../src/reports/infrastructure/db/drizzle-flow-reader';
import { DrizzleReportFilterReader } from '../../src/reports/infrastructure/db/drizzle-report-filter-reader';
import { presentIncomeExpenses } from '../../src/reports/infrastructure/http/present-income-expenses';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { testDatabaseUrl } from '../helpers/test-database';
import {
  linkTag,
  newAccount,
  newCategory,
  newTag,
  newTransfer,
  newUserId,
  readScope,
} from '../movements/db-fixtures';
import { FakePreferences, FixedClock } from './fakes';
import { newCard, newMovementAt, newNamedCategory, newStatement } from './flow-fixtures';

const BUENOS_AIRES = 'America/Argentina/Buenos_Aires';

let connection: DatabaseConnection;
let byCategory: GetExpensesByCategory;
let incomeExpenses: GetIncomeExpenses;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
  const deps = {
    clock: new FixedClock(new Date('2026-12-15T16:00:00.000Z')),
    preferences: new FakePreferences({
      displayCurrency: 'ARS',
      defaultRateType: 'mep',
      timeZone: BUENOS_AIRES,
    }),
    filters: new DrizzleReportFilterReader(connection.db),
    flows: new DrizzleFlowReader(connection.db),
  };
  byCategory = new GetExpensesByCategory(deps);
  incomeExpenses = new GetIncomeExpenses({ ...deps, present: presentIncomeExpenses });
});

afterAll(async () => {
  await connection.pool.end();
});

/** A card closing on the 24th and due on the 5th, with the September and October statements stored. */
async function world(options: { statements?: boolean; closingDay?: number; dueDay?: number } = {}) {
  const ana = await newUserId(connection.db, { timeZone: BUENOS_AIRES });
  const cardArs = await newAccount(connection.pool, ana, false, 'ARS');
  const cardUsd = await newAccount(connection.pool, ana, false, 'USD');
  const bank = await newAccount(connection.pool, ana, false, 'ARS');
  const food = await newNamedCategory(connection.pool, ana, { name: 'Food' });
  const cardId = await newCard(connection.pool, {
    ownerId: ana,
    arsAccountId: cardArs,
    usdAccountId: cardUsd,
    closingDay: options.closingDay ?? 24,
    dueDay: options.dueDay ?? 5,
  });
  if (options.statements !== false) {
    await newStatement(connection.pool, {
      cardId,
      ownerId: ana,
      period: '2026-09',
      closingDate: '2026-09-24',
      dueDate: '2026-10-05',
    });
    await newStatement(connection.pool, {
      cardId,
      ownerId: ana,
      period: '2026-10',
      closingDate: '2026-10-24',
      dueDate: '2026-11-05',
    });
  }
  return { ana, scope: await readScope(ana), cardArs, cardUsd, bank, food, cardId };
}

type World = Awaited<ReturnType<typeof world>>;

const spend = (
  w: World,
  fields: { amount: bigint; occurredAt: string; accountId?: string; rate?: bigint },
) =>
  newMovementAt(connection.pool, {
    ownerId: w.ana,
    accountId: fields.accountId ?? w.cardArs,
    categoryId: w.food,
    amount: fields.amount,
    occurredAt: fields.occurredAt,
    ...(fields.rate === undefined ? {} : { rate: fields.rate }),
  });

const SEPTEMBER = { from: '2026-09-01', to: '2026-09-30' };
const OCTOBER = { from: '2026-10-01', to: '2026-10-31' };

const totalOf = async (w: World, range: { from: string; to: string }, extra: object = {}) =>
  (await byCategory.execute(w.scope, { ...range, ...extra })).total;

describe('card purchases in the reports, on their own date (P-08)', () => {
  it.each([
    ['with stored statements', {}],
    ['with no stored statement', { statements: false }],
  ])('counts a September purchase in September %s', async (_name, options) => {
    const w = await world(options);
    await spend(w, { amount: 3000000n, occurredAt: '2026-09-20T15:00:00Z' });

    const september = await byCategory.execute(w.scope, SEPTEMBER);

    expect(september.categories).toEqual([
      { categoryId: w.food, name: 'Food', defaultKey: null, amount: '3000000' },
    ]);
    expect(await totalOf(w, OCTOBER)).toBe('0');
  });

  it('counts the purchase once, and its statement payment as no spending and no income', async () => {
    const w = await world();
    await spend(w, { amount: 3000000n, occurredAt: '2026-09-20T15:00:00Z' });
    await newTransfer(connection.pool, {
      ownerId: w.ana,
      accountId: w.bank,
      destinationAccountId: w.cardArs,
      amount: 3000000n,
    });

    const response = await incomeExpenses.execute(w.scope, {
      from: '2026-09-01',
      to: '2026-12-15',
    });

    expect(response.months.map((month) => [month.month, month.income, month.expenses])).toEqual([
      ['2026-09', '0', '3000000'],
      ['2026-10', '0', '0'],
      ['2026-11', '0', '0'],
      ['2026-12', '0', '0'],
    ]);
  });

  it('keeps the date of a purchase a bank file billed on a later statement', async () => {
    const w = await world();
    await spend(w, { amount: 700n, occurredAt: '2026-09-20T15:00:00Z' });
    await connection.pool.query(
      `insert into movement_card_statements (movement_id, owner_id, card_id, period, kind)
       select id, owner_id, $2, '2026-10', 'purchase' from movements where owner_id = $1`,
      [w.ana, w.cardId],
    );

    expect(await totalOf(w, SEPTEMBER)).toBe('700');
  });

  it('converts a 20.00 USD card purchase with its own frozen rate', async () => {
    const w = await world();
    await spend(w, {
      amount: 2000n,
      occurredAt: '2026-09-20T15:00:00Z',
      accountId: w.cardUsd,
      rate: 14000000n,
    });

    expect(await totalOf(w, SEPTEMBER)).toBe('2800000');
  });

  it('counts the purchase in its month when filtered by the card account or a tag', async () => {
    const w = await world();
    const tagged = await spend(w, { amount: 100n, occurredAt: '2026-09-20T15:00:00Z' });
    await spend(w, { amount: 20n, occurredAt: '2026-09-21T15:00:00Z', accountId: w.bank });
    const tag = await newTag(connection.pool, w.ana, 'viaje');
    await linkTag(connection.pool, { movementId: tagged, tagId: tag, ownerId: w.ana, position: 0 });

    expect(await totalOf(w, SEPTEMBER, { accountId: w.cardArs })).toBe('100');
    expect(await totalOf(w, SEPTEMBER, { tag: 'viaje' })).toBe('100');
    expect(await totalOf(w, OCTOBER, { accountId: w.cardArs })).toBe('0');
  });

  it('does not count the card purchase of another user for the caller', async () => {
    const mine = await world();
    const other = await world();
    await spend(other, { amount: 9999n, occurredAt: '2026-09-20T15:00:00Z' });

    expect(await totalOf(mine, SEPTEMBER)).toBe('0');
    expect(await totalOf(other, SEPTEMBER)).toBe('9999');
  });

  it('keeps an income on a card account as income, never as spending', async () => {
    const w = await world();
    const salary = await newCategory(connection.pool, w.ana, 'income');
    await newMovementAt(connection.pool, {
      ownerId: w.ana,
      accountId: w.cardArs,
      categoryId: salary,
      amount: 7000n,
      occurredAt: '2026-09-20T15:00:00Z',
      type: 'income',
    });

    const response = await incomeExpenses.execute(w.scope, SEPTEMBER);

    expect(response.months).toEqual([{ month: '2026-09', income: '7000', expenses: '0' }]);
  });

  it('treats a tag holding SQL text as plain text that matches nothing (error path)', async () => {
    const w = await world();
    await spend(w, { amount: 100n, occurredAt: '2026-09-20T15:00:00Z' });

    await expect(totalOf(w, SEPTEMBER, { tag: "x' or '1'='1" })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
