import {
  incomeExpensesResponseSchema,
  listStatementExpensesResponseSchema,
  listStatementsResponseSchema,
  sendMovementToGroupResponseSchema,
  type CreditCardResponse,
  type StatementResponse,
} from '@pesly/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCreditCardRoutes } from '../../src/credit-cards';
import { createGroupRoutes } from '../../src/groups';
import {
  createAccountMovements,
  createCardCreditRecorder,
  createCardExpenses,
  createCardPayments,
  createCardPurchases,
  createExpenseCategoryGuard,
  createExpenseRecorder,
  createInstallmentWriteLimit,
  createMovementRoutes,
  createStatementPaymentRecorder,
} from '../../src/movements';
import { renderGroupNoticeText } from '../../src/notices';
import { createReportRoutes } from '../../src/reports';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { createLogger } from '../../src/shared/logging/logger';
import { MutableClock } from '../fakes/mutable-clock';
import {
  call,
  createGroup,
  invitationTokenOf,
  PASSWORD,
  readGroup,
  type TestUser,
} from '../groups/routes-harness';
import { createIdentityHarness } from '../helpers/identity-harness';
import { seedUser, sessionFrom, signIn } from '../helpers/session-client';
import { testDatabaseUrl } from '../helpers/test-database';
import { newCategory } from '../movements/db-fixtures';

let connection: DatabaseConnection;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});

afterAll(async () => {
  await connection.pool.end();
});

/** Cards, movements, groups and reports on one real session stack; today is 2026-11-10. */
function buildApi() {
  const db = connection.db;
  const logger = createLogger({ level: 'error', destination: { write: () => undefined } });
  const clock = new MutableClock(new Date('2026-11-10T15:00:00.000Z'));
  const harness = createIdentityHarness(connection, {
    realSessions: true,
    routerFactories: [
      createCreditCardRoutes({
        db,
        logger,
        activity: createAccountMovements(db),
        expenses: createExpenseRecorder(db, logger, { clock }),
        purchases: createCardPurchases(db),
        cardExpenses: createCardExpenses(db),
        credits: createCardCreditRecorder(db),
        cardPayments: createCardPayments(db),
        paymentRecorder: createStatementPaymentRecorder(db, logger, { clock }),
        categories: createExpenseCategoryGuard(db),
        writeLimit: createInstallmentWriteLimit(db, logger, { clock }),
        clock,
      }),
      createGroupRoutes({ db, logger, clock, renderNoticeText: renderGroupNoticeText }),
      createMovementRoutes({ db, logger, clock }),
      createReportRoutes({ db, logger, clock }),
    ],
  });
  const makeUser = async (name: string): Promise<TestUser> => {
    const email = `${name}-${crypto.randomUUID()}@statement-expenses.test`;
    const id = await seedUser(connection, { email, password: PASSWORD });
    return { id, email, cookies: sessionFrom(await signIn(harness.app, email, PASSWORD)) };
  };
  return { app: harness.app, makeUser };
}

type Api = ReturnType<typeof buildApi>;

/** A Visa closing on the 24th, with the statements of September, October and November stored. */
async function world(api: Api) {
  const ana = await api.makeUser('ana');
  const created = await call(api.app, 'post', '/credit-cards', ana.cookies, {
    name: 'Visa',
    closingDay: 24,
    dueDay: 5,
  });
  expect(created.status).toBe(201);
  const card = created.body as CreditCardResponse;
  await connection.pool.query(
    `insert into credit_card_statements (card_id, owner_id, period, closing_date, due_date)
     values ($1, $2, '2026-09', '2026-09-24', '2026-10-05'), ($1, $2, '2026-10', '2026-10-24', '2026-11-05')`,
    [card.id, ana.id],
  );
  const categoryId = await newCategory(connection.pool, ana.id, 'expense');
  return { ana, card, categoryId };
}

type World = Awaited<ReturnType<typeof world>>;

async function spend(
  w: World,
  fields: {
    amount: bigint;
    occurredAt: string;
    currency?: 'ARS' | 'USD';
    note?: string;
    billedOn?: string;
    refund?: true;
  },
): Promise<string> {
  const refund = fields.refund === true;
  const { rows } = await connection.pool.query<{ id: string }>(
    `insert into movements (owner_id, type, account_id, category_id, amount, occurred_at, rate, rate_source, note)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
    [
      w.ana.id,
      refund ? 'adjustment' : 'expense',
      fields.currency === 'USD' ? w.card.usdAccountId : w.card.arsAccountId,
      refund ? null : w.categoryId,
      fields.amount.toString(),
      fields.occurredAt,
      refund ? null : '14000000',
      refund ? null : 'manual',
      fields.note ?? null,
    ],
  );
  const id = rows[0]?.id ?? '';
  if (fields.billedOn !== undefined) {
    await connection.pool.query(
      `insert into movement_card_statements (movement_id, owner_id, card_id, period, kind)
       values ($1, $2, $3, $4, $5)`,
      [id, w.ana.id, w.card.id, fields.billedOn, refund ? 'refund' : 'purchase'],
    );
  }
  return id;
}

async function statementsOf(api: Api, w: World): Promise<Map<string, StatementResponse>> {
  const response = await call(
    api.app,
    'get',
    `/credit-cards/${w.card.id}/statements`,
    w.ana.cookies,
  );
  expect(response.status).toBe(200);
  const { items } = listStatementsResponseSchema.parse(response.body);
  return new Map(items.map((item) => [item.period, item]));
}

async function expensesOf(api: Api, w: World, statement: StatementResponse | undefined) {
  const response = await call(
    api.app,
    'get',
    `/credit-cards/${w.card.id}/statements/${statement?.id ?? ''}/expenses`,
    w.ana.cookies,
  );
  expect(response.status).toBe(200);
  return listStatementExpensesResponseSchema.parse(response.body).items;
}

describe('GET /credit-cards/:id/statements/:statementId/expenses', () => {
  it('lists every purchase and refund of each statement once, and they add up to its total', async () => {
    const api = buildApi();
    const w = await world(api);
    await spend(w, { amount: 100n, occurredAt: '2026-08-01T15:00:00Z', note: 'Older than all' });
    await spend(w, { amount: 900n, occurredAt: '2026-10-10T15:00:00Z', note: 'Super' });
    // 23:30 of the closing day in Buenos Aires is already the next day in UTC.
    await spend(w, { amount: 70n, occurredAt: '2026-10-25T02:30:00Z', note: 'Last minute' });
    await spend(w, { amount: 5n, occurredAt: '2026-10-25T03:30:00Z', note: 'Next cycle' });
    await spend(w, { amount: 1299n, currency: 'USD', occurredAt: '2026-10-11T15:00:00Z' });
    await spend(w, {
      amount: 40n,
      occurredAt: '2026-10-12T15:00:00Z',
      note: 'Billed late',
      billedOn: '2026-11',
    });
    await spend(w, {
      amount: 300n,
      occurredAt: '2026-10-15T15:00:00Z',
      note: 'Returned',
      billedOn: '2026-10',
      refund: true,
    });

    const statements = await statementsOf(api, w);
    const october = await expensesOf(api, w, statements.get('2026-10'));

    expect(
      october.map(({ note, kind, currency, amount, day }) => [note, kind, currency, amount, day]),
    ).toEqual([
      ['Last minute', 'purchase', 'ARS', '70', '2026-10-24'],
      ['Returned', 'refund', 'ARS', '300', '2026-10-15'],
      [null, 'purchase', 'USD', '1299', '2026-10-11'],
      ['Super', 'purchase', 'ARS', '900', '2026-10-10'],
    ]);
    expect(october.every((item) => item.groupExpense === null)).toBe(true);
    for (const statement of statements.values()) {
      const sum = { ARS: 0n, USD: 0n };
      for (const item of await expensesOf(api, w, statement)) {
        sum[item.currency] += item.kind === 'refund' ? -BigInt(item.amount) : BigInt(item.amount);
      }
      expect({ period: statement.period, ARS: `${sum.ARS}`, USD: `${sum.USD}` }).toEqual({
        period: statement.period,
        ...statement.totals,
      });
    }
  });

  it('tells what each installment of a statement is', async () => {
    const api = buildApi();
    const w = await world(api);
    const created = await call(
      api.app,
      'post',
      `/credit-cards/${w.card.id}/installment-purchases`,
      w.ana.cookies,
      {
        categoryId: w.categoryId,
        currency: 'ARS',
        amount: '120000000',
        installments: 12,
        purchasedOn: '2026-10-02',
        note: 'Heladera',
      },
    );
    expect(created.status).toBe(201);

    const november = (await statementsOf(api, w)).get('2026-11');

    expect(november?.installments).toMatchObject([
      { number: 2, count: 12, note: 'Heladera', purchasedOn: '2026-10-02', amount: '10000000' },
    ]);
    expect(await expensesOf(api, w, november)).toEqual([]);
  });

  it('a purchase sent whole to another member is linked once and changes neither the statement nor the debt, and leaves the spending of the sender', async () => {
    const api = buildApi();
    const w = await world(api);
    const bob = await api.makeUser('bob');
    const group = await createGroup(api.app, w.ana);
    await call(api.app, 'post', '/groups/join', bob.cookies, {
      token: await invitationTokenOf(api.app, w.ana, group.id),
    });
    const { members } = await readGroup(api.app, w.ana, group.id);
    const movementId = await spend(w, { amount: 4_500_001n, occurredAt: '2026-10-10T15:00:00Z' });
    await spend(w, { amount: 1_000n, occurredAt: '2026-10-11T15:00:00Z' });
    const before = (await statementsOf(api, w)).get('2026-10');
    const expensesInOctober = async () => {
      const response = await call(
        api.app,
        'get',
        '/reports/income-expenses?from=2026-10-01&to=2026-10-31',
        w.ana.cookies,
      );
      expect(response.status).toBe(200);
      return incomeExpensesResponseSchema.parse(response.body).months[0]?.expenses;
    };
    expect(await expensesInOctober()).toBe('4501001');

    const send = (memberIds: string[]) =>
      call(api.app, 'post', `/groups/${group.id}/expenses/from-movement`, w.ana.cookies, {
        movementId,
        description: 'Zapatillas de Bob',
        split: { mode: 'equal', memberIds },
      });
    const everyone = members.map((member) => member.id);
    // Everyone but the sender: that one member owes the whole amount.
    const options = await call(
      api.app,
      'get',
      `/groups/${group.id}/expense-options`,
      w.ana.cookies,
    );
    const self = (options.body as { selfMemberId: string }).selfMemberId;
    const other = everyone.filter((id) => id !== self);
    const sent = await send(other);

    expect(sent.status).toBe(201);
    const expense = sendMovementToGroupResponseSchema.parse(sent.body);
    expect(expense.shares).toMatchObject([{ memberId: other[0], amount: '4500001' }]);
    const after = (await statementsOf(api, w)).get('2026-10');
    expect(after).toEqual(before);
    const listed = await expensesOf(api, w, after);
    expect(listed.map((item) => item.groupExpense)).toEqual([
      null,
      { groupId: group.id, expenseId: expense.id, adopted: true },
    ]);
    expect(await expensesInOctober()).toBe('1000');

    const again = await send(everyone);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'GROUP_MOVEMENT_ALREADY_SENT' });
  });

  it('answers 404 to another user, for a missing statement and for one of another card (sad path)', async () => {
    const api = buildApi();
    const w = await world(api);
    const other = await world(api);
    const bob = await api.makeUser('bob');
    const own = (await statementsOf(api, w)).get('2026-10')?.id ?? '';
    const foreign = (await statementsOf(api, other)).get('2026-10')?.id ?? '';
    const path = (statementId: string) =>
      `/credit-cards/${w.card.id}/statements/${statementId}/expenses`;

    expect((await call(api.app, 'get', path(own), bob.cookies)).status).toBe(404);
    expect((await call(api.app, 'get', path(foreign), w.ana.cookies)).status).toBe(404);
    expect((await call(api.app, 'get', path(crypto.randomUUID()), w.ana.cookies)).status).toBe(404);
  });

  it('answers 400 for a malformed statement id (invalid input)', async () => {
    const api = buildApi();
    const w = await world(api);
    const response = await call(
      api.app,
      'get',
      `/credit-cards/${w.card.id}/statements/october/expenses`,
      w.ana.cookies,
    );
    expect(response.status).toBe(400);
  });
});
