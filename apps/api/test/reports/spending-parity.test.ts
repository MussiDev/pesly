import {
  budgetSpendingListResponseSchema,
  categoryDetailResponseSchema,
  dashboardResponseSchema,
  expensesByCategoryResponseSchema,
  incomeExpensesResponseSchema,
  listMovementsResponseSchema,
  movementSummaryResponseSchema,
} from '@pesly/shared';
import type { Express } from 'express';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createBudgetRoutes } from '../../src/budgets';
import { createDashboardRoutes } from '../../src/dashboard';
import { createMovementRoutes } from '../../src/movements';
import { createReportRoutes } from '../../src/reports';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { createLogger } from '../../src/shared/logging/logger';
import {
  newBudgetWithVersions,
  newGroup,
  newGroupCategory,
  newGroupExpense,
  newMember,
  newMovementAt,
} from '../budgets/spending-fixtures';
import { FixedClock } from '../dashboard/fakes';
import { addRealUser, getJson, type RealUser } from '../dashboard/real-app';
import { createIdentityHarness } from '../helpers/identity-harness';
import { testDatabaseUrl } from '../helpers/test-database';
import { newAccount, newAdjustment, newCategory, newTransfer } from '../movements/db-fixtures';
import { newCard, newInstallmentPurchase, newStatement } from './flow-fixtures';
import * as previous from './previous-release-contracts';

/**
 * One data set, every surface that shows "Gastado" (P-08). Spent is consumption by the date of the
 * purchase: the whole installment purchase, a card purchase whether its statement is paid or not,
 * only the caller's share of a group expense, less the card refunds. Card payments, transfers and
 * balance adjustments are not spending.
 */
const NOW = new Date('2026-12-20T16:00:00.000Z');

/** Cash 50,000, card 5,000, installment purchase 120,000, share 10,000, USD 10 at 1,000. */
const DECEMBER_IN_CATEGORY = 19_500_000n;
const DECEMBER_REFUND = 1_500_000n;
const DECEMBER = DECEMBER_IN_CATEGORY - DECEMBER_REFUND;
/** A card purchase of a paid statement (7,000) and one of an unpaid statement (4,000). */
const NOVEMBER = 1_100_000n;
/** An installment purchase of 3,000 bought in October. */
const OCTOBER = 300_000n;

let connection: DatabaseConnection;
let get: (path: string) => Promise<unknown>;
let app: Express;
let food: string;

async function cardLink(
  pool: pg.Pool,
  link: { movementId: string; ownerId: string; cardId: string; period: string; kind: string },
): Promise<void> {
  await pool.query(
    'insert into movement_card_statements (movement_id, owner_id, card_id, period, kind) values ($1, $2, $3, $4, $5)',
    [link.movementId, link.ownerId, link.cardId, link.period, link.kind],
  );
}

async function seed(ana: RealUser, bea: RealUser): Promise<void> {
  const { pool } = connection;
  const ownerId = ana.id;
  const bank = await newAccount(pool, ownerId);
  const visaArs = await newAccount(pool, ownerId);
  const visaUsd = await newAccount(pool, ownerId, false, 'USD');
  const masterArs = await newAccount(pool, ownerId);
  const masterUsd = await newAccount(pool, ownerId, false, 'USD');
  food = await newCategory(pool, ownerId, 'expense');
  const visa = await newCard(pool, {
    ownerId,
    arsAccountId: visaArs,
    usdAccountId: visaUsd,
    closingDay: 25,
    dueDay: 5,
  });
  const master = await newCard(pool, {
    ownerId,
    arsAccountId: masterArs,
    usdAccountId: masterUsd,
    closingDay: 1,
    dueDay: 28,
  });
  for (const [cardId, period, closingDate, dueDate] of [
    [visa, '2026-11', '2026-11-25', '2026-12-05'],
    [visa, '2026-12', '2026-12-25', '2027-01-05'],
    [master, '2026-12', '2026-12-01', '2026-12-28'],
  ] as const) {
    await newStatement(pool, { cardId, ownerId, period, closingDate, dueDate });
  }
  const spend = (accountId: string, amount: bigint, day: string, rate?: bigint) =>
    newMovementAt(pool, {
      ownerId,
      accountId,
      categoryId: food,
      amount,
      occurredAt: `${day}T15:00:00Z`,
      ...(rate === undefined ? {} : { rate }),
    });

  await spend(visaArs, 700_000n, '2026-11-20');
  await spend(masterArs, 400_000n, '2026-11-28');
  await spend(bank, 5_000_000n, '2026-12-02');
  await spend(visaArs, 500_000n, '2026-12-03');
  await spend(visaUsd, 1_000n, '2026-12-06', 10_000_000n);

  await newInstallmentPurchase(pool, {
    ownerId,
    cardId: visa,
    categoryId: food,
    purchasedOn: '2026-10-10',
    installments: ['2026-10', '2026-11', '2026-12'].map((period) => ({ period, amount: 100_000n })),
  });
  await newInstallmentPurchase(pool, {
    ownerId,
    cardId: visa,
    categoryId: food,
    purchasedOn: '2026-12-10',
    installments: ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'].map(
      (period) => ({ period, amount: 2_000_000n }),
    ),
  });

  const refund = await newAdjustment(pool, {
    ownerId,
    accountId: visaArs,
    amount: DECEMBER_REFUND,
    occurredAt: '2026-12-12T15:00:00Z',
  });
  await cardLink(pool, {
    movementId: refund,
    ownerId,
    cardId: visa,
    period: '2026-12',
    kind: 'refund',
  });
  // Neither a payment nor a balance correction is spending.
  await newTransfer(pool, {
    ownerId,
    accountId: bank,
    destinationAccountId: visaArs,
    amount: 800_000n,
  });
  await newAdjustment(pool, {
    ownerId,
    accountId: bank,
    amount: 123_400n,
    occurredAt: '2026-12-04T15:00:00Z',
  });

  const name = await pool.query<{ name: string }>('select name from categories where id = $1', [
    food,
  ]);
  const groupId = await newGroup(pool);
  const anaMember = await newMember(pool, groupId, ownerId);
  const beaMember = await newMember(pool, groupId, bea.id);
  await newGroupExpense(pool, {
    groupId,
    payerMemberId: anaMember,
    categoryId: await newGroupCategory(pool, groupId, { name: name.rows[0]?.name ?? '' }),
    amount: 3_000_000n,
    occurredAt: '2026-12-05T15:00:00Z',
    payerMovementId: await spend(bank, 3_000_000n, '2026-12-05'),
    shares: [
      { memberId: anaMember, amount: 1_000_000n },
      { memberId: beaMember, amount: 2_000_000n },
    ],
  });

  await newBudgetWithVersions(pool, {
    ownerId,
    versions: [{ effectiveFrom: '2026-10-01', amount: 30_000_000n, categoryIds: [food] }],
  });
}

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
  const logger = createLogger({ level: 'silent' });
  const clock = new FixedClock(NOW);
  const options = { db: connection.db, logger, clock };
  ({ app } = createIdentityHarness(connection, {
    realSessions: true,
    routerFactories: [
      createDashboardRoutes(options),
      createReportRoutes(options),
      createBudgetRoutes(options),
      createMovementRoutes({ db: connection.db, logger }),
    ],
  }));
});

// The shared setup empties the database before every test.
beforeEach(async () => {
  const ana = await addRealUser(connection, app, 'ana-spent');
  const bea = await addRealUser(connection, app, 'bea-spent');
  await seed(ana, bea);
  get = async (path) => {
    const response = await getJson(app, path, ana.cookies);
    expect(response.status, response.text).toBe(200);
    return response.body;
  };
});

afterAll(async () => {
  await connection.pool.end();
});

const RANGE = 'from=2026-10-01&to=2026-12-20';
const MONTH = 'from=2026-12-01&to=2026-12-20';

describe('one definition of "spent" on every surface (P-08)', () => {
  it('shows it on the home screen, with the card money to pay apart', async () => {
    const home = dashboardResponseSchema.parse(await get('/dashboard'));

    expect(home.month.expenses).toBe(DECEMBER.toString());
    expect(
      Object.fromEntries(home.categories.map((row) => [row.categoryId ?? 'none', row.amount])),
    ).toEqual({
      [food]: DECEMBER_IN_CATEGORY.toString(),
      none: (-DECEMBER_REFUND).toString(),
    });
    // Only the unpaid statement due this month: the paid one and next month's are not.
    expect(home.month.pendingCard).toMatchObject({
      amounts: { ars: '400000', usd: '0' },
      nextDueDate: '2026-12-28',
    });
  });

  it('shows it in the expenses by category report', async () => {
    const month = expensesByCategoryResponseSchema.parse(
      await get(`/reports/expenses-by-category?${MONTH}`),
    );

    expect(month.total).toBe(DECEMBER.toString());
    expect(month.categories.map((row) => row.amount)).toEqual([
      DECEMBER_IN_CATEGORY.toString(),
      (-DECEMBER_REFUND).toString(),
    ]);
  });

  it('shows it month by month in the income and expenses report', async () => {
    const report = incomeExpensesResponseSchema.parse(
      await get(`/reports/income-expenses?${RANGE}`),
    );

    expect(report.months.map((month) => month.expenses)).toEqual(
      [OCTOBER, NOVEMBER, DECEMBER].map(String),
    );
  });

  it('lists it item by item in the category detail', async () => {
    const detail = categoryDetailResponseSchema.parse(
      await get(`/reports/category-detail?categoryId=${food}&month=2026-12`),
    );

    expect(detail.total).toBe(DECEMBER_IN_CATEGORY.toString());
    expect(detail.items.map((item) => [item.source, item.amount]).sort()).toEqual(
      [
        ['installment', '12000000'],
        ['movement', '1000000'],
        ['movement', '500000'],
        ['movement', '5000000'],
        ['share', '1000000'],
      ].sort(),
    );
  });

  it('spends the same against the budget', async () => {
    const spent = async (month: string) =>
      budgetSpendingListResponseSchema.parse(await get(`/budgets/spending?month=${month}`))
        .budgets[0]?.spent;

    expect(await spent('2026-12')).toBe(DECEMBER_IN_CATEGORY.toString());
    expect(await spent('2026-11')).toBe(NOVEMBER.toString());
    expect(await spent('2026-10')).toBe(OCTOBER.toString());
  });

  it('adds up to the same in the movements summary, each currency apart', async () => {
    const { rows } = movementSummaryResponseSchema.parse(
      await get('/movements/summary?from=2026-12-01&to=2026-12-31'),
    );
    const sum = (currency: string) =>
      rows
        .filter((row) => row.type === 'expense' && row.currency === currency)
        .reduce((total, row) => total + BigInt(row.amount), 0n);

    // The USD purchase stays in dollars here; the other screens convert it to 10,000.00 ARS.
    expect(sum('USD')).toBe(1_000n);
    expect(sum('ARS')).toBe(DECEMBER - 1_000_000n);
  });
});

// The web app of the previous release stays open in tabs and installed apps after the API changes.
describe('the previous release reads the new answers', () => {
  it('parses the dashboard, and shows no pending box it would explain with the old rule', async () => {
    const home = previous.dashboardResponseSchema.parse(await get('/dashboard'));

    expect(home.month.pendingCard).toMatchObject({ amount: '0', unconvertedCount: 0 });
  });

  it('parses both flow reports', async () => {
    const byCategory = await get(`/reports/expenses-by-category?${MONTH}`);
    const flows = await get(`/reports/income-expenses?${RANGE}`);

    expect(previous.expensesByCategoryResponseSchema.safeParse(byCategory).error).toBeUndefined();
    expect(previous.incomeExpensesResponseSchema.safeParse(flows).error).toBeUndefined();
  });

  it('parses the category detail, with no installment number to invent', async () => {
    const detail = previous.categoryDetailResponseSchema.parse(
      await get(`/reports/category-detail?categoryId=${food}&month=2026-12`),
    );

    const purchase = detail.items.find((item) => item.source === 'installment');
    expect(purchase).toMatchObject({ installment: null, dueDate: null });
  });
});

describe('the movement list explains the total (P-08)', () => {
  const list = async (query: string) =>
    listMovementsResponseSchema.parse(await get(`/movements?${query}&withCardPurchases=true`));
  const spentIn = async (query: string) =>
    movementSummaryResponseSchema
      .parse(await get(`/movements/summary?${query}`))
      .rows.filter((row) => row.type === 'expense' && row.currency === 'ARS')
      .reduce((total, row) => total + BigInt(row.amount), 0n);
  const DECEMBER_QUERY = 'from=2026-12-01&to=2026-12-31';

  it('lists an installment purchase once, whole, on its purchase date, with its card', async () => {
    const page = await list(DECEMBER_QUERY);

    expect(page.installmentPurchases).toEqual([
      expect.objectContaining({
        amount: '12000000',
        currency: 'ARS',
        installmentCount: 6,
        purchasedOn: '2026-12-10',
        categoryId: food,
      }),
    ]);
    expect(page.installmentPurchases[0]?.cardName).not.toBe('');
  });

  it('adds its visible rows up to the total, counting only the share of a group payment', async () => {
    const query = `${DECEMBER_QUERY}&type=expense`;
    const page = await list(query);
    const rows = page.items.reduce((total, item) => {
      if (page.cardRefundIds.includes(item.id)) return total - BigInt(item.amount);
      // The row of a group payment shows the whole payment and says that only the share counts.
      if (page.groupLinks[item.id] !== undefined) return total + 1_000_000n;
      // The dollar purchase is in its own currency.
      return item.amount === '1000' ? total : total + BigInt(item.amount);
    }, 0n);
    const purchases = page.installmentPurchases.reduce(
      (total, purchase) => total + BigInt(purchase.amount),
      0n,
    );

    expect(page.cardRefundIds).toHaveLength(1);
    expect(rows + purchases).toBe(await spentIn(query));
  });

  it('keeps the refund in sight when balance adjustments are hidden', async () => {
    const page = await list(`${DECEMBER_QUERY}&hideAdjustments=true`);

    expect(page.cardRefundIds).toHaveLength(1);
    expect(page.items.filter((item) => item.type === 'adjustment').map((item) => item.id)).toEqual(
      page.cardRefundIds,
    );
  });

  it.each([
    ['type=income', 0],
    ['type=transfer', 0],
    [`accountId=00000000-0000-4000-8000-000000000000`, 0],
    ['tag=trip', 0],
    ['type=expense', 1],
  ])('narrows the purchases by %s as the total does', async (filter, expected) => {
    const page = await list(`${DECEMBER_QUERY}&${filter}`);

    expect(page.installmentPurchases).toHaveLength(expected);
  });

  it('narrows the purchases by category and by period', async () => {
    expect((await list(`${DECEMBER_QUERY}&categoryId=${food}`)).installmentPurchases).toHaveLength(
      1,
    );
    expect((await list('from=2026-12-11&to=2026-12-31')).installmentPurchases).toHaveLength(0);
    expect((await list('limit=100')).installmentPurchases.map((row) => row.purchasedOn)).toEqual([
      '2026-12-10',
      '2026-10-10',
    ]);
  });

  it.each([1, 2, 3, 100])(
    'splits them across pages of %i with no repeat and no gap',
    async (limit) => {
      const seen: string[] = [];
      let offset = 0;
      for (;;) {
        const page = await list(`limit=${limit}&offset=${offset}`);
        seen.push(...page.installmentPurchases.map((row) => row.id));
        offset += page.items.length;
        if (page.items.length === 0 || offset >= page.total) break;
      }

      expect(seen).toHaveLength(2);
      expect(new Set(seen).size).toBe(2);
    },
  );

  it('sends the previous release the same rows as before and no purchases', async () => {
    const body = await get(`/movements?${DECEMBER_QUERY}&type=expense`);
    const parsed = previous.listMovementsResponseSchema.parse(body);

    expect(parsed.items.every((item) => item.type === 'expense')).toBe(true);
    expect(body).toMatchObject({ installmentPurchases: [], cardRefundIds: [] });
  });
});
