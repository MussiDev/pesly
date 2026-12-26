import {
  cardContentsResponseSchema,
  checkStatementImportResponseSchema,
  creditCardResponseSchema,
  statementResponseSchema,
  type CreditCardResponse,
} from '@pesly/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAccountRoutes } from '../../src/accounts';
import { createCategoryRoutes } from '../../src/categories';
import {
  createCardAccountLinks,
  createCreditCardRoutes,
  createInstallmentCategoryUsage,
} from '../../src/credit-cards';
import {
  createAccountMovements,
  createCardPayments,
  createCardCreditRecorder,
  createCardExpenses,
  createCardPurchases,
  createCategoryUsage,
  createExpenseCategoryGuard,
  createExpenseRecorder,
  createInstallmentWriteLimit,
  createStatementPaymentRecorder,
} from '../../src/movements';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { createLogger } from '../../src/shared/logging/logger';
import { createIdentityHarness } from '../helpers/identity-harness';
import {
  cookieHeader,
  seedUser,
  sessionFrom,
  signIn,
  type SessionCookies,
} from '../helpers/session-client';
import { testDatabaseUrl } from '../helpers/test-database';
import { trustedHeaders } from '../helpers/test-env';
import {
  newGroup,
  newGroupCategory,
  newGroupExpense,
  newMember,
} from '../budgets/spending-fixtures';
import { newAccount, newCategory } from '../movements/db-fixtures';

let connection: DatabaseConnection;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});

afterAll(async () => {
  await connection.pool.end();
});

beforeEach(async () => {
  await connection.pool.query(
    `insert into exchange_rates (rate_type, buy, sell, provider_updated_at, fetched_at)
     values ('mep', 12900000, 13000000, now(), now())
     on conflict (rate_type) do update set buy = excluded.buy, sell = excluded.sell, fetched_at = now()`,
  );
});

const PASSWORD = 'a long enough passphrase';
let sequence = 0;

/** Today is 2026-10-06 in America/Cordoba (UTC-3) at 12:00. */
class FixedClock {
  now(): Date {
    return new Date('2026-10-06T15:00:00.000Z');
  }
}

async function setup() {
  sequence += 1;
  const logger = createLogger({ level: 'debug', destination: { write: () => undefined } });
  const clock = new FixedClock();
  const movementUsage = createCategoryUsage(connection.db);
  const installmentUsage = createInstallmentCategoryUsage(connection.db);
  const harness = createIdentityHarness(connection, {
    realSessions: true,
    routerFactories: [
      createCreditCardRoutes({
        db: connection.db,
        logger,
        activity: createAccountMovements(connection.db, () => clock.now()),
        expenses: createExpenseRecorder(connection.db, logger, { clock }),
        purchases: createCardPurchases(connection.db),
        cardExpenses: createCardExpenses(connection.db),
        credits: createCardCreditRecorder(connection.db),
        cardPayments: createCardPayments(connection.db),
        paymentRecorder: createStatementPaymentRecorder(connection.db, logger, { clock }),
        categories: createExpenseCategoryGuard(connection.db),
        writeLimit: createInstallmentWriteLimit(connection.db, logger, { clock }),
        clock,
      }),
      createCategoryRoutes({
        db: connection.db,
        logger,
        usage: {
          isUsed: async (id: string) =>
            (await movementUsage.isUsed(id)) || (await installmentUsage.isUsed(id)),
        },
      }),
      createAccountRoutes({
        db: connection.db,
        logger,
        movements: createAccountMovements(connection.db, () => clock.now()),
        links: createCardAccountLinks(connection.db),
      }),
    ],
  });
  const anaEmail = `ana-${sequence}@card-restart.test`;
  const bobEmail = `bob-${sequence}@card-restart.test`;
  const anaId = await seedUser(connection, { email: anaEmail, password: PASSWORD });
  await seedUser(connection, { email: bobEmail, password: PASSWORD });
  const ana = sessionFrom(await signIn(harness.app, anaEmail, PASSWORD));
  const bob = sessionFrom(await signIn(harness.app, bobEmail, PASSWORD));
  return { app: harness.app, anaId, ana, bob };
}

type Setup = Awaited<ReturnType<typeof setup>>;

function call(
  app: Express,
  method: 'get' | 'post' | 'delete',
  path: string,
  cookies?: Partial<SessionCookies>,
  body?: Record<string, unknown>,
) {
  const req = request(app)[method](path).set(trustedHeaders);
  if (cookies) req.set('Cookie', cookieHeader(cookies));
  return method !== 'post' ? req : req.send(body);
}

async function cardWithCategory(s: Setup) {
  const created = await call(s.app, 'post', '/credit-cards', s.ana, {
    name: 'Visa',
    closingDay: 24,
    dueDay: 5,
  });
  expect(created.status).toBe(201);
  const card: CreditCardResponse = creditCardResponseSchema.parse(created.body);
  return { card, categoryId: await newCategory(connection.pool, s.anaId, 'expense') };
}

const line = (overrides: Record<string, unknown> = {}) => ({
  date: '2026-09-10',
  description: 'Tienda',
  voucher: null,
  currency: 'ARS',
  amount: '10000',
  installmentNumber: null,
  installmentCount: null,
  kind: 'purchase',
  ...overrides,
});

const AUGUST = { closingDate: '2026-08-24', dueDate: '2026-09-05' };
const SEPTEMBER = { closingDate: '2026-09-24', dueDate: '2026-10-05' };

const zPeriods = (body: unknown) =>
  (body as { items: unknown[] }).items.map((item) => statementResponseSchema.parse(item));

async function balanceOf(s: Setup, accountId: string): Promise<string> {
  const response = await call(s.app, 'get', `/accounts/${accountId}`, s.ana);
  expect(response.status).toBe(200);
  return (response.body as { balance: string }).balance;
}

/** August (10,000) and September (8,000 plus installment 1 of 3 of 3,000), each one paid from the bank. */
async function twoPaidMonths() {
  const s = await setup();
  const { card, categoryId } = await cardWithCategory(s);
  const bank = await newAccount(connection.pool, s.anaId);
  const base = `/credit-cards/${card.id}`;
  const importFile = (dates: object, lines: object[]) =>
    call(s.app, 'post', `${base}/statement-imports`, s.ana, { ...dates, categoryId, lines });
  const statements = async () =>
    zPeriods((await call(s.app, 'get', `${base}/statements`, s.ana)).body);
  const statementOf = async (period: string) => {
    const found = (await statements()).find((item) => item.period === period);
    if (!found) throw new Error(`missing statement ${period}`);
    return found;
  };
  const pay = async (period: string, amount: string, occurredAt: string) =>
    call(s.app, 'post', `${base}/payments`, s.ana, {
      currency: 'ARS',
      sourceAccountId: bank,
      amount,
      occurredAt,
      statementId: (await statementOf(period)).id,
    });
  const september = [
    line({ amount: '8000' }),
    line({ description: 'Cuotas', amount: '1000', installmentNumber: 1, installmentCount: 3 }),
  ];
  expect((await importFile(AUGUST, [line({ date: '2026-08-10' })])).status).toBe(201);
  expect((await importFile(SEPTEMBER, september)).status).toBe(201);
  expect((await pay('2026-08', '10000', '2026-09-05T15:00:00.000Z')).status).toBe(201);
  expect((await pay('2026-09', '9000', '2026-10-05T15:00:00.000Z')).status).toBe(201);
  return { s, card, base, bank, categoryId, importFile, statements, statementOf, september };
}

describe('the balances of a card and its bank', () => {
  it('charges the installments of the closed statements, so paying them leaves no false credit', async () => {
    const w = await twoPaidMonths();
    // Installment 2 is on the open October statement: pending debt, not balance yet.
    expect(await balanceOf(w.s, w.card.arsAccountId)).toBe('0');
    expect(await balanceOf(w.s, w.bank)).toBe('-19000');
    for (const period of ['2026-08', '2026-09']) {
      expect((await w.statementOf(period)).payments?.ARS.status).toBe('paid');
    }
  });
});

describe('GET and DELETE /credit-cards/:id/contents', () => {
  it('restarts from a month: earlier statements, purchases and payments stay as they were', async () => {
    const w = await twoPaidMonths();
    const august = await w.statementOf('2026-08');

    const preview = await call(w.s.app, 'get', `${w.base}/contents?from=2026-09`, w.s.ana);
    expect(cardContentsResponseSchema.parse(preview.body)).toEqual({
      expenses: 1,
      installmentPurchases: 1,
      payments: 1,
      adjustments: 0,
      keptGroupExpenses: 0,
    });

    const erased = await call(w.s.app, 'delete', `${w.base}/contents?from=2026-09`, w.s.ana);
    expect(erased.status).toBe(204);

    expect(await w.statementOf('2026-08')).toEqual(august);
    expect((await w.statementOf('2026-09')).totals.ARS).toBe('0');
    expect(await balanceOf(w.s, w.bank)).toBe('-19000');
    expect(await balanceOf(w.s, w.card.arsAccountId)).toBe('0');

    const again = await w.importFile(SEPTEMBER, w.september);
    expect(again.body).toMatchObject({ created: 2, skipped: 0 });
    expect((await w.statementOf('2026-09')).totals.ARS).toBe('9000');
  });

  it('empties the whole card and leaves it ready to import again', async () => {
    const w = await twoPaidMonths();

    const erased = await call(w.s.app, 'delete', `${w.base}/contents`, w.s.ana);

    expect(erased.status).toBe(204);
    expect((await w.statements()).map((item) => item.period)).toEqual(['2026-10']);
    expect(await balanceOf(w.s, w.bank)).toBe('-19000');
    expect(await balanceOf(w.s, w.card.arsAccountId)).toBe('0');
    const again = await w.importFile(AUGUST, [line({ date: '2026-08-10' })]);
    expect(again.body).toMatchObject({ created: 1, skipped: 0 });
  });

  it('lets a card with movements be deleted once it was emptied', async () => {
    const w = await twoPaidMonths();

    const refused = await call(w.s.app, 'delete', w.base, w.s.ana);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'CARD_HAS_MOVEMENTS' });

    await call(w.s.app, 'delete', `${w.base}/contents`, w.s.ana);
    expect((await call(w.s.app, 'delete', w.base, w.s.ana)).status).toBe(204);
    expect((await call(w.s.app, 'get', w.base, w.s.ana)).status).toBe(404);
    expect(await balanceOf(w.s, w.bank)).toBe('-19000');
  });

  it('starts from the last statement alone, with the balance of the bank on every day', async () => {
    const w = await twoPaidMonths();

    await call(w.s.app, 'delete', `${w.base}/contents`, w.s.ana);
    const only = await w.importFile(SEPTEMBER, [
      line({ amount: '8000' }),
      line({ description: 'Cuotas', amount: '1000', installmentNumber: 2, installmentCount: 3 }),
    ]);

    expect(only.body).toMatchObject({ created: 2, skipped: 0 });
    expect((await w.statements()).map((item) => [item.period, item.totals.ARS])).toEqual([
      ['2026-10', '1000'],
      ['2026-09', '9000'],
    ]);
    expect(await balanceOf(w.s, w.card.arsAccountId)).toBe('-9000');
    expect(await balanceOf(w.s, w.bank)).toBe('-19000');
    const { rows } = await connection.pool.query(
      `select type, amount::text, note, occurred_at from movements where account_id = $1
       order by occurred_at`,
      [w.bank],
    );
    expect(rows).toEqual([
      {
        type: 'adjustment',
        amount: '-10000',
        note: 'Visa',
        occurred_at: new Date('2026-09-05T15:00:00.000Z'),
      },
      {
        type: 'adjustment',
        amount: '-9000',
        note: 'Visa',
        occurred_at: new Date('2026-10-05T15:00:00.000Z'),
      },
    ]);
  });

  it('keeps an expense shared with a group, and offers it as a duplicate afterwards', async () => {
    const w = await twoPaidMonths();
    const { rows } = await connection.pool.query<{ id: string }>(
      `select id from movements where owner_id = $1 and note = 'Tienda' and amount = 8000`,
      [w.s.anaId],
    );
    const movementId = rows[0]?.id;
    const groupId = await newGroup(connection.pool);
    const memberId = await newMember(connection.pool, groupId, w.s.anaId);
    await newGroupExpense(connection.pool, {
      groupId,
      payerMemberId: memberId,
      amount: 8000n,
      occurredAt: '2026-09-10T15:00:00Z',
      categoryId: await newGroupCategory(connection.pool, groupId, { name: 'Super' }),
      payerMovementId: movementId,
      shares: [{ memberId, amount: 8000n }],
    });

    const preview = await call(w.s.app, 'get', `${w.base}/contents`, w.s.ana);
    expect(preview.body).toMatchObject({ expenses: 1, keptGroupExpenses: 1 });
    await call(w.s.app, 'delete', `${w.base}/contents`, w.s.ana);

    const check = await call(w.s.app, 'post', `${w.base}/statement-imports/check`, w.s.ana, {
      closingDate: SEPTEMBER.closingDate,
      lines: w.september,
    });
    expect(check.status).toBe(200);
    expect(
      checkStatementImportResponseSchema.parse(check.body).lines.map((item) => item.match?.id),
    ).toEqual([movementId, undefined]);
  });

  it('answers 404 for a card of someone else and 400 for a bad month (sad path)', async () => {
    const w = await twoPaidMonths();
    for (const method of ['get', 'delete'] as const) {
      expect((await call(w.s.app, method, `${w.base}/contents`, w.s.bob)).status).toBe(404);
      const bad = await call(w.s.app, method, `${w.base}/contents?from=2026-13`, w.s.ana);
      expect(bad.status).toBe(400);
      expect((await call(w.s.app, method, `${w.base}/contents`)).status).toBe(401);
    }
    expect(await balanceOf(w.s, w.bank)).toBe('-19000');
  });
});

describe('POST /credit-cards/:id/statements/:statementId/settle', () => {
  it('marks a statement as paid without moving a bank account, and a repeat changes nothing', async () => {
    const s = await setup();
    const { card, categoryId } = await cardWithCategory(s);
    const base = `/credit-cards/${card.id}`;
    await call(s.app, 'post', `${base}/statement-imports`, s.ana, {
      ...AUGUST,
      categoryId,
      lines: [
        line({ date: '2026-08-10' }),
        line({ kind: 'refund', amount: '2500', date: '2026-08-11' }),
      ],
    });
    const listed = zPeriods((await call(s.app, 'get', `${base}/statements`, s.ana)).body);
    const august = listed.find((item) => item.period === '2026-08');
    expect(august?.totals.ARS).toBe('7500');
    const path = `${base}/statements/${august?.id ?? ''}/settle`;

    const first = await call(s.app, 'post', path, s.ana, {});
    const second = await call(s.app, 'post', path, s.ana, {});

    expect(first.status).toBe(200);
    expect(statementResponseSchema.parse(first.body).payments?.ARS).toEqual({
      paid: '7500',
      status: 'paid',
    });
    expect(second.body).toEqual(first.body);
    expect(await balanceOf(s, card.arsAccountId)).toBe('0');
    expect((await call(s.app, 'post', path, s.bob, {})).status).toBe(404);
  });
});
