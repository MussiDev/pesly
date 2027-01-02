import {
  dashboardResponseSchema,
  incomeExpensesResponseSchema,
  installmentPurchaseResponseSchema,
  listInstallmentPurchasesResponseSchema,
  listMovementsResponseSchema,
  listStatementsResponseSchema,
  movementSummaryResponseSchema,
  sendMovementToGroupResponseSchema,
  type SendMovementToGroupResponse,
} from '@pesly/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCreditCardRoutes } from '../../src/credit-cards';
import { createDashboardRoutes } from '../../src/dashboard';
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
import { createIdentityHarness } from '../helpers/identity-harness';
import { seedUser, sessionFrom, signIn } from '../helpers/session-client';
import { testDatabaseUrl } from '../helpers/test-database';
import { newAccount, newCategory } from '../movements/db-fixtures';
import {
  call,
  createGroup,
  invitationTokenOf,
  PASSWORD,
  readGroup,
  type Method,
  type TestUser,
} from './routes-harness';

let connection: DatabaseConnection;
let sequence = 0;
const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = new Date('2027-01-08T15:00:00.000Z');

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});

afterAll(async () => {
  await connection.pool.end();
});

/**
 * Ana and Bob in one group on 8 January 2027, and Ana's card, which closes on the 24th. The
 * purchase of 12 installments of 5 November is on its third one.
 */
async function world(purchase: Record<string, unknown> = {}) {
  const logger = createLogger({ level: 'error', destination: { write: () => undefined } });
  const boughtAt = new Date('2026-11-05T15:00:00.000Z');
  const clock = new MutableClock(boughtAt);
  const { db, pool } = connection;
  const harness = createIdentityHarness(connection, {
    realSessions: true,
    routerFactories: [
      createGroupRoutes({ db, logger, clock, renderNoticeText: renderGroupNoticeText }),
      createMovementRoutes({ db, logger, clock }),
      createReportRoutes({ db, logger, clock }),
      createDashboardRoutes({ db, logger, clock }),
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
    ],
  });
  async function makeUser(name: string): Promise<TestUser> {
    sequence += 1;
    const email = `${name}-${String(sequence)}@send-installment.test`;
    const id = await seedUser(connection, { email, password: PASSWORD });
    return { id, email, cookies: sessionFrom(await signIn(harness.app, email, PASSWORD)) };
  }
  const ana = await makeUser('ana');
  const bob = await makeUser('bob');
  const group = await createGroup(harness.app, ana);
  const joined = await call(harness.app, 'post', '/groups/join', bob.cookies, {
    token: await invitationTokenOf(harness.app, ana, group.id),
  });
  expect(joined.status).toBe(200);
  const members = {
    ana: (await readGroup(harness.app, ana, group.id)).selfMemberId,
    bob: (await readGroup(harness.app, bob, group.id)).selfMemberId,
  };

  const as = (user: TestUser, method: Method, path: string, body?: Record<string, unknown>) =>
    call(harness.app, method, path, user.cookies, body);

  const categoryId = await newCategory(pool, ana.id, 'expense');
  const card = await as(ana, 'post', '/credit-cards', { name: 'Visa', closingDay: 24, dueDay: 5 });
  expect(card.status).toBe(201);
  const cardId = (card.body as { id: string }).id;
  const bought = await as(ana, 'post', `/credit-cards/${cardId}/installment-purchases`, {
    currency: 'ARS',
    categoryId,
    amount: '12000000',
    installments: 12,
    purchasedOn: '2026-11-05',
    note: 'Heladera',
    ...purchase,
  });
  expect(bought.status).toBe(201);
  const { id: purchaseId } = installmentPurchaseResponseSchema.parse(bought.body);

  clock.advance(TODAY.getTime() - boughtAt.getTime());

  const both = { mode: 'equal', memberIds: [members.ana, members.bob] };
  const send = (overrides: Record<string, unknown> = {}, user = ana) =>
    as(user, 'post', `/groups/${group.id}/expenses/from-installment`, {
      purchaseId,
      number: 3,
      description: 'Heladera, cuota 3 de 12',
      split: both,
      ...overrides,
    });
  return {
    clock,
    ana,
    bob,
    groupId: group.id,
    members,
    cardId,
    purchaseId,
    categoryId,
    as,
    both,
    send,
    async sent(overrides: Record<string, unknown> = {}): Promise<SendMovementToGroupResponse> {
      const response = await send(overrides);
      expect(response.status).toBe(201);
      return sendMovementToGroupResponseSchema.parse(response.body);
    },
    async statement(period: string) {
      const response = await as(ana, 'get', `/credit-cards/${cardId}/statements`);
      expect(response.status).toBe(200);
      const { items } = listStatementsResponseSchema.parse(response.body);
      const found = items.find((item) => item.period === period);
      if (!found) throw new Error(`no statement of ${period}`);
      return found;
    },
  };
}

const shareOf = (expense: SendMovementToGroupResponse, memberId: string) =>
  expense.shares.find((share) => share.memberId === memberId)?.amount ?? '0';

describe('POST /groups/:id/expenses/from-installment', () => {
  it('sends the current installment, never the total of the purchase, dated today', async () => {
    const w = await world();
    const expense = await w.sent();

    expect(expense).toMatchObject({
      amount: '1000000',
      currency: 'ARS',
      description: 'Heladera, cuota 3 de 12',
      payerMemberId: w.members.ana,
      payerMovementId: null,
      occurredAt: '2027-01-08T15:00:00.000Z',
      installment: { purchaseId: w.purchaseId, number: 3 },
    });
    expect(shareOf(expense, w.members.bob)).toBe('500000');
  });

  it('keeps an exact split and a percentage split as they were asked', async () => {
    const w = await world({ amount: '228000000', installments: 4 });
    const exact = await w.sent({
      split: {
        mode: 'exact',
        shares: [
          { memberId: w.members.ana, amount: '19000000' },
          { memberId: w.members.bob, amount: '38000000' },
        ],
      },
    });
    expect(exact.amount).toBe('57000000');
    expect(shareOf(exact, w.members.ana)).toBe('19000000');
    expect(shareOf(exact, w.members.bob)).toBe('38000000');

    const percentage = await w.sent({
      number: 2,
      split: {
        mode: 'percentage',
        shares: [
          { memberId: w.members.ana, basisPoints: 3000 },
          { memberId: w.members.bob, basisPoints: 7000 },
        ],
      },
    });
    expect(shareOf(percentage, w.members.bob)).toBe('39900000');
  });

  it('lets the other person owe all of it, and leaves the odd cent to the payer', async () => {
    const w = await world({ amount: '9999999', installments: 3 });
    const half = await w.sent();
    expect(half.amount).toBe('3333333');
    expect(shareOf(half, w.members.ana)).toBe('1666667');
    expect(shareOf(half, w.members.bob)).toBe('1666666');

    const all = await w.sent({ number: 2, split: { mode: 'equal', memberIds: [w.members.bob] } });
    expect(shareOf(all, w.members.ana)).toBe('0');
    expect(shareOf(all, w.members.bob)).toBe('3333333');
  });

  it('sends an installment in dollars in dollars', async () => {
    const w = await world({ currency: 'USD', amount: '120000' });
    expect(await w.sent()).toMatchObject({ amount: '10000', currency: 'USD' });
  });

  it('tells two purchases of the same merchant apart', async () => {
    const w = await world();
    const twin = await w.as(w.ana, 'post', `/credit-cards/${w.cardId}/installment-purchases`, {
      currency: 'ARS',
      categoryId: w.categoryId,
      amount: '12000000',
      installments: 6,
      purchasedOn: '2026-11-05',
      note: 'Heladera',
    });
    const twinId = installmentPurchaseResponseSchema.parse(twin.body).id;
    await w.sent();

    const { installments } = await w.statement('2027-01');
    const partOf = (purchaseId: string) =>
      installments.find((row) => row.purchaseId === purchaseId)?.groupPart;
    expect(partOf(w.purchaseId)).toMatchObject({ groupId: w.groupId, othersAmount: '500000' });
    expect(partOf(twinId)).toBeNull();
    expect((await w.sent({ purchaseId: twinId })).amount).toBe('2000000');
  });

  it('refuses an installment of a statement that has not started (sad path)', async () => {
    const w = await world();
    const early = await w.send({ number: 4 });
    expect(early.status).toBe(400);
    expect(early.body).toMatchObject({ code: 'GROUP_INSTALLMENT_NOT_DUE' });

    w.clock.advance(17 * DAY_MS);
    expect((await w.send({ number: 4 })).status).toBe(201);
  });

  it('sends each installment once, also when two requests arrive together (sad path)', async () => {
    const w = await world();
    const answers = await Promise.all([w.send(), w.send(), w.send()]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
    const again = await w.send();
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'GROUP_INSTALLMENT_ALREADY_SENT' });
  });

  it('answers 404 for what is not the caller’s (sad path)', async () => {
    const w = await world();
    for (const overrides of [{ purchaseId: randomUUID() }, { number: 13 }]) {
      expect((await w.send(overrides)).status).toBe(404);
    }
    // Bob is in the group, but the purchase is Ana's.
    expect((await w.send({}, w.bob)).status).toBe(404);
    const other = await world();
    expect(
      (
        await w.as(other.ana, 'post', `/groups/${w.groupId}/expenses/from-installment`, {
          purchaseId: other.purchaseId,
          number: 3,
          description: 'x',
          split: w.both,
        })
      ).status,
    ).toBe(404);
  });

  it('refuses a split that is not of the group or does not add up, and a foreign category (sad path)', async () => {
    const w = await world();
    const stranger = await w.send({ split: { mode: 'equal', memberIds: [randomUUID()] } });
    expect(stranger.body).toMatchObject({ code: 'GROUP_SPLIT_MEMBER_INVALID' });
    const short = await w.send({
      split: { mode: 'exact', shares: [{ memberId: w.members.bob, amount: '1' }] },
    });
    expect(short.body).toMatchObject({ code: 'GROUP_SPLIT_AMOUNT_MISMATCH' });
    const category = await w.send({ categoryId: w.categoryId });
    expect(category.body).toMatchObject({ code: 'GROUP_EXPENSE_CATEGORY_INVALID' });
    const empty = await w.send({ description: '' });
    expect(empty.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    const { rows } = await connection.pool.query(
      'select 1 from group_expenses where group_id = $1',
      [w.groupId],
    );
    expect(rows).toEqual([]);
  });
});

describe('an installment that is in a group', () => {
  it('keeps its amount and no movement, and takes the rest of an edit', async () => {
    const w = await world();
    const expense = await w.sent();
    const path = `/groups/${w.groupId}/expenses/${expense.id}`;
    const body = {
      amount: expense.amount,
      occurredAt: expense.occurredAt,
      categoryId: expense.categoryId,
      description: 'Heladera',
      split: { mode: 'equal', memberIds: [w.members.bob] },
      baseVersion: expense.version,
    };
    const changed = await w.as(w.ana, 'put', path, { ...body, amount: '1' });
    expect(changed.status).toBe(400);
    expect(changed.body).toMatchObject({ code: 'GROUP_EXPENSE_AMOUNT_FIXED' });

    const edited = await w.as(w.ana, 'put', path, body);
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      amount: expense.amount,
      description: 'Heladera',
      installment: { purchaseId: w.purchaseId, number: 3 },
    });

    const linked = await w.as(w.ana, 'post', `${path}/payer-movement`, {
      mode: 'adopt',
      movementId: randomUUID(),
    });
    expect(linked.status).toBe(409);
    expect(linked.body).toMatchObject({ code: 'GROUP_EXPENSE_ALREADY_LINKED' });
  });

  it('can be sent again once its expense is deleted', async () => {
    const w = await world();
    const expense = await w.sent();
    const removed = await w.as(
      w.ana,
      'delete',
      `/groups/${w.groupId}/expenses/${expense.id}?baseVersion=${String(expense.version)}`,
    );
    expect(removed.status).toBe(204);
    expect((await w.send()).status).toBe(201);
  });

  it('keeps the purchase and the card from being deleted until it leaves the group (sad path)', async () => {
    const w = await world();
    await w.sent();
    const purchase = `/credit-cards/${w.cardId}/installment-purchases/${w.purchaseId}`;
    const refused = await w.as(w.ana, 'delete', purchase);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'CARD_INSTALLMENT_SHARED' });
    const restart = await w.as(w.ana, 'delete', `/credit-cards/${w.cardId}/contents`);
    expect(restart.status).toBe(409);
    const { items } = listInstallmentPurchasesResponseSchema.parse(
      (await w.as(w.ana, 'get', `/credit-cards/${w.cardId}/installment-purchases`)).body,
    );
    expect(items[0]?.installments[2]?.groupPart).toMatchObject({ groupName: 'Casa' });
    expect(items[0]?.installments[1]?.groupPart).toBeNull();
  });

  it('changes the figures only when the statement is marked as paid, and undoing it puts them back', async () => {
    const w = await world();
    await w.sent({ number: 2, description: 'Heladera, cuota 2 de 12' });
    const figures = async () => {
      const response = await w.as(
        w.ana,
        'get',
        '/reports/income-expenses?from=2026-11-01&to=2027-01-08',
      );
      expect(response.status).toBe(200);
      const { months } = incomeExpensesResponseSchema.parse(response.body);
      return Object.fromEntries(
        months.map(({ month, expenses, groups }) => [month, [expenses, groups?.paidForOthers]]),
      );
    };
    const before = await figures();
    expect(before['2026-11']?.[0]).toBe('12000000');
    expect(before['2027-01']?.[0]).toBe('0');

    const { id } = await w.statement('2026-12');
    const settled = await w.as(
      w.ana,
      'post',
      `/credit-cards/${w.cardId}/statements/${id ?? ''}/settle`,
      {},
    );
    expect(settled.status).toBeLessThan(300);
    const after = await figures();
    expect(after['2026-11']?.[0]).toBe('11500000');
    expect(after['2027-01']).toEqual(['0', '500000']);
    const home = dashboardResponseSchema.parse((await w.as(w.ana, 'get', '/dashboard')).body);
    expect(home.month).toMatchObject({ groups: { paidForOthers: '500000' } });

    await connection.pool.query("delete from movements where owner_id = $1 and type <> 'expense'", [
      w.ana.id,
    ]);
    expect(await figures()).toEqual(before);
  });
});

describe('a payment that covers an old debt and a new one', () => {
  it('is split the same way in the report, the home, the movements and their summary', async () => {
    const w = await world();
    const dinner = await w.as(w.bob, 'post', `/groups/${w.groupId}/expenses`, {
      payerMemberId: w.members.ana,
      amount: '4000000',
      currency: 'ARS',
      occurredAt: '2026-12-20T15:00:00.000Z',
      categoryId: (await w.sent()).categoryId,
      description: 'Cena',
      split: w.both,
    });
    expect(dinner.status).toBe(201);
    const accountId = await newAccount(connection.pool, w.ana.id);
    const paid = await w.as(w.bob, 'post', `/groups/${w.groupId}/settlements`, {
      kind: 'single',
      fromMemberId: w.members.bob,
      toMemberId: w.members.ana,
      currency: 'ARS',
      amount: '2500000',
      occurredAt: '2027-01-08T12:00:00.000Z',
    });
    expect(paid.status).toBe(201);
    const { id: paymentId } = paid.body as { id: string };

    const split = { received: '500000', returned: '2000000', paidForOthers: '0', compensated: '0' };
    const read = async (path: string) => {
      const response = await w.as(w.ana, 'get', path);
      expect(response.status).toBe(200);
      return response.body as unknown;
    };
    const january = async () =>
      incomeExpensesResponseSchema
        .parse(await read('/reports/income-expenses?from=2026-12-01&to=2027-01-08'))
        .months.at(-1);
    expect((await january())?.groups).toEqual({ ...split, withoutAccount: '2500000' });

    const chosen = await w.as(
      w.ana,
      'put',
      `/groups/${w.groupId}/settlements/${paymentId}/receiver-account`,
      { accountId },
    );
    expect(chosen.status).toBe(200);
    const expected = { ...split, withoutAccount: '0' };
    expect(await january()).toMatchObject({ income: '0', groups: expected });
    const home = dashboardResponseSchema.parse(await read('/dashboard'));
    expect(home.month).toMatchObject({ income: '0', groups: expected });
    const period = 'from=2027-01-01&to=2027-01-31';
    const summary = movementSummaryResponseSchema.parse(
      await read(`/movements/summary?${period}&accountId=${accountId}`),
    );
    expect(summary.groups).toEqual([{ currency: 'ARS', ...expected }]);
    const list = listMovementsResponseSchema.parse(
      await read(`/movements?withCardPurchases=true&${period}`),
    );
    expect(list.groupPayments).toMatchObject([
      { id: paymentId, amount: '2500000', returned: '2000000' },
    ]);
    // Only expenses were asked for: nothing of a payment belongs there.
    const spent = movementSummaryResponseSchema.parse(
      await read(`/movements/summary?${period}&type=expense`),
    );
    expect(spent.groups).toBeUndefined();
  });
});
