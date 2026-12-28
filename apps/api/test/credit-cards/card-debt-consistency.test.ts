import { cardDebt, listAccountsResponseSchema } from '@pesly/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAccountRoutes } from '../../src/accounts';
import { createCardAccountLinks, createCardInstallmentDebts } from '../../src/credit-cards';
import { createDashboardRoutes } from '../../src/dashboard';
import { createAccountMovements } from '../../src/movements';
import { createReportRoutes } from '../../src/reports';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { createLogger } from '../../src/shared/logging/logger';
import { FixedClock } from '../dashboard/fakes';
import { addRealUser, getJson } from '../dashboard/real-app';
import { BUENOS_AIRES, NOW } from '../dashboard/world-fixtures';
import { createIdentityHarness } from '../helpers/identity-harness';
import { testDatabaseUrl } from '../helpers/test-database';
import { newCategory } from '../movements/db-fixtures';
import { accountWith, installmentPurchaseOf, transferAt } from '../reports/net-worth-fixtures';

// Today is 2026-10-06 in Buenos Aires: the August and September statements are closed, the October
// one is open and November is not stored yet.
const STATEMENTS = ['08', '09', '10'].map((month) => ({
  period: `2026-${month}`,
  closingDate: `2026-${month}-20`,
  dueDate: `2026-${month}-28`,
}));

let connection: DatabaseConnection;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});

afterAll(async () => {
  await connection.pool.end();
});

function buildApp() {
  const clock = new FixedClock(NOW);
  const logger = createLogger({ level: 'silent' });
  const { db } = connection;
  return createIdentityHarness(connection, {
    realSessions: true,
    routerFactories: [
      createAccountRoutes({
        db,
        logger,
        movements: createAccountMovements(db, () => clock.now()),
        links: createCardAccountLinks(db),
        installments: createCardInstallmentDebts(db, clock),
      }),
      createDashboardRoutes({ db, logger, clock }),
      createReportRoutes({ db, logger, clock }),
    ],
  }).app;
}

interface Purchase {
  currency: 'ARS' | 'USD';
  firstPeriod: string;
  count: number;
  each: bigint;
  /** Paid into the card account before today. */
  paid?: bigint;
}

/** Each purchase sits on a card of its own; returns what each place says is owed. */
async function scenario(purchases: Purchase[]) {
  const app = buildApp();
  const user = await addRealUser(connection, app, 'debt');
  const category = await newCategory(connection.pool, user.id, 'expense');
  for (const purchase of purchases) {
    await installmentPurchaseOf(connection.pool, {
      ownerId: user.id,
      categoryId: category,
      purchasedOn: '2026-08-01',
      statements: STATEMENTS,
      accountType: 'credit_card',
      ...purchase,
    });
    const { rows } = await connection.pool.query<{ id: string }>(
      `select case $2 when 'ARS' then ars_account_id else usd_account_id end as id
       from credit_cards where owner_id = $1 order by created_at desc limit 1`,
      [user.id, purchase.currency],
    );
    if (purchase.paid !== undefined) {
      const cash = await accountWith(connection.pool, {
        ownerId: user.id,
        currency: purchase.currency,
        opening: purchase.paid,
      });
      await transferAt(connection.pool, {
        ownerId: user.id,
        accountId: cash,
        destinationAccountId: rows[0]?.id ?? '',
        amount: purchase.paid,
        occurredAt: '2026-10-01T12:00:00Z',
      });
    }
  }

  const accounts = listAccountsResponseSchema.parse(
    (await getJson(app, '/accounts?archived=false&limit=100', user.cookies)).body,
  );
  const cardDetails = { ARS: 0n, USD: 0n };
  for (const account of accounts.items.filter((item) => item.type === 'credit_card')) {
    cardDetails[account.currency] += cardDebt(
      BigInt(accounts.pendingInstallments?.[account.id] ?? '0'),
      BigInt(account.balance),
    );
  }
  const dashboard = (await getJson(app, '/dashboard', user.cookies)).body as {
    netWorth: { ars: string; usd: string };
  };
  const report = (
    await getJson(app, '/reports/net-worth?from=2026-09-01&to=2026-10-06', user.cookies)
  ).body as { points: { ars: string; usd: string }[] };
  const last = report.points[report.points.length - 1];

  // Every paid amount comes out of a cash account funded with it, so net worth is the debt alone.
  return {
    myMoneyCards: {
      ARS: -BigInt(accounts.debtTotals.ARS ?? '0'),
      USD: -BigInt(accounts.debtTotals.USD ?? '0'),
    },
    cardDetails,
    myMoneyNet: {
      ARS: -BigInt(accounts.netWorthTotals.ARS ?? '0'),
      USD: -BigInt(accounts.netWorthTotals.USD ?? '0'),
    },
    dashboard: { ARS: -BigInt(dashboard.netWorth.ars), USD: -BigInt(dashboard.netWorth.usd) },
    report: { ARS: -BigInt(last?.ars ?? 'x'), USD: -BigInt(last?.usd ?? 'x') },
  };
}

const everywhere = (ARS: bigint, USD = 0n) => {
  const owed = { ARS, USD };
  return { myMoneyCards: owed, cardDetails: owed, myMoneyNet: owed, dashboard: owed, report: owed };
};

describe(`card debt is the same everywhere (${BUENOS_AIRES})`, () => {
  it('owes nothing for installments of closed statements that were paid', async () => {
    const owed = await scenario([
      { currency: 'ARS', firstPeriod: '2026-08', count: 2, each: 1000n, paid: 2000n },
    ]);

    expect(owed).toEqual(everywhere(0n));
  });

  it('owes once the installments of closed statements left unpaid', async () => {
    const owed = await scenario([
      { currency: 'ARS', firstPeriod: '2026-08', count: 2, each: 1000n },
    ]);

    expect(owed).toEqual(everywhere(2000n));
  });

  it('owes the installments still to come', async () => {
    const owed = await scenario([
      { currency: 'ARS', firstPeriod: '2026-10', count: 3, each: 1000n },
    ]);

    expect(owed).toEqual(everywhere(3000n));
  });

  it('keeps pesos and dollars apart', async () => {
    const owed = await scenario([
      { currency: 'ARS', firstPeriod: '2026-09', count: 3, each: 1000n, paid: 1000n },
      { currency: 'USD', firstPeriod: '2026-09', count: 2, each: 70n },
    ]);

    expect(owed).toEqual(everywhere(2000n, 140n));
  });

  it('shows a card in credit when more was paid than is owed', async () => {
    const owed = await scenario([
      { currency: 'ARS', firstPeriod: '2026-09', count: 2, each: 1000n, paid: 2500n },
    ]);

    expect(owed).toEqual(everywhere(-500n));
  });
});
