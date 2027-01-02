import { randomUUID } from 'node:crypto';
import {
  listAccountsResponseSchema,
  listMovementsResponseSchema,
  settlementPageSchema,
  settlementResponseSchema,
  type ListMovementsResponse,
  type SettlementResponse,
} from '@pesly/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DrizzleAccountFlowReader } from '../../src/reports/infrastructure/db/drizzle-account-flow-reader';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { testDatabaseUrl } from '../helpers/test-database';
import { newAccount, readScope } from '../movements/db-fixtures';
import { movementBody } from '../movements/obligations-harness';
import { changeWorld, OCCURRED_AT, type ChangeWorld } from './change-routes-world';
import { call, type TestUser } from './routes-harness';

/** Ana says in which of her accounts a payment entered, whoever recorded it. */

let connection: DatabaseConnection;
let w: ChangeWorld;
let anaPesos: string;
let bobPesos: string;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});

afterAll(async () => {
  await connection.pool.end();
});

beforeEach(async () => {
  w = await changeWorld(connection, { withAccountRoutes: true });
  anaPesos = await newAccount(connection.pool, w.ana.id);
  bobPesos = await newAccount(connection.pool, w.bob.id);
});

const AMOUNT = '345678950';

async function paid(
  recorder: TestUser,
  overrides: Record<string, unknown> = {},
): Promise<SettlementResponse> {
  const response = await call(
    w.api.app,
    'post',
    `/groups/${w.groupId}/settlements`,
    recorder.cookies,
    {
      kind: 'single',
      fromMemberId: w.bobMember,
      toMemberId: w.anaMember,
      currency: 'ARS',
      amount: AMOUNT,
      occurredAt: OCCURRED_AT,
      ...overrides,
    },
  );
  expect(response.status).toBe(201);
  return settlementResponseSchema.parse(response.body);
}

const choose = (user: TestUser, settlementId: string, body: unknown, groupId = w.groupId) =>
  call(
    w.api.app,
    'put',
    `/groups/${groupId}/settlements/${settlementId}/receiver-account`,
    user.cookies,
    body as Record<string, unknown>,
  );

async function balance(user: TestUser, accountId: string): Promise<string | undefined> {
  const response = await call(w.api.app, 'get', '/accounts?archived=false&limit=100', user.cookies);
  return listAccountsResponseSchema
    .parse(response.body)
    .items.find((account) => account.id === accountId)?.balance;
}

async function read(user: TestUser, settlementId: string): Promise<SettlementResponse> {
  const response = await call(
    w.api.app,
    'get',
    `/groups/${w.groupId}/settlements/${settlementId}`,
    user.cookies,
  );
  expect(response.status).toBe(200);
  return settlementResponseSchema.parse(response.body);
}

async function movements(user: TestUser, query = ''): Promise<ListMovementsResponse> {
  const response = await call(
    w.api.app,
    'get',
    `/movements?withCardPurchases=true${query}`,
    user.cookies,
  );
  expect(response.status).toBe(200);
  return listMovementsResponseSchema.parse(response.body);
}

const paymentIds = async (user: TestUser, query = '') =>
  (await movements(user, query)).groupPayments.map((payment) => payment.id);

describe('the balance of the receiver', () => {
  it('goes up once when the other person recorded the payment from their own account', async () => {
    const payment = await paid(w.bob, { accountId: bobPesos });
    expect(await balance(w.ana, anaPesos)).toBe('0');

    expect((await choose(w.ana, payment.id, { accountId: anaPesos })).status).toBe(200);
    expect((await choose(w.ana, payment.id, { accountId: anaPesos })).status).toBe(200);

    expect(await balance(w.ana, anaPesos)).toBe(AMOUNT);
    expect(await balance(w.bob, bobPesos)).toBe(`-${AMOUNT}`);
  });

  it('goes up once when the receiver recorded it, and moves with the account they choose later', async () => {
    const savings = await newAccount(connection.pool, w.ana.id);
    const payment = await paid(w.ana, { accountId: anaPesos });
    expect(await balance(w.ana, anaPesos)).toBe(AMOUNT);

    expect((await choose(w.ana, payment.id, { accountId: savings })).status).toBe(200);
    expect(await balance(w.ana, anaPesos)).toBe('0');
    expect(await balance(w.ana, savings)).toBe(AMOUNT);

    expect((await choose(w.ana, payment.id, { accountId: null })).status).toBe(200);
    expect(await balance(w.ana, savings)).toBe('0');
    expect((await choose(w.ana, payment.id, { accountId: anaPesos })).status).toBe(200);
    expect(await balance(w.ana, anaPesos)).toBe(AMOUNT);
  });

  it('can be chosen later when the receiver or a third member recorded it with no account', async () => {
    for (const recorder of [w.ana, w.carol]) {
      const payment = await paid(recorder);
      expect((await choose(w.ana, payment.id, { accountId: anaPesos })).status).toBe(200);
    }
    expect(await balance(w.ana, anaPesos)).toBe(String(2n * BigInt(AMOUNT)));
  });

  it('follows the payment when whoever recorded it changes or deletes it', async () => {
    const payment = await paid(w.bob, { accountId: bobPesos });
    await choose(w.ana, payment.id, { accountId: anaPesos });
    const path = `/groups/${w.groupId}/settlements/${payment.id}`;

    const changed = await call(w.api.app, 'patch', path, w.bob.cookies, {
      amount: '1200000000',
      baseVersion: payment.version,
    });
    expect(changed.status).toBe(200);
    expect(await balance(w.ana, anaPesos)).toBe('1200000000');

    const deleted = await call(
      w.api.app,
      'delete',
      `${path}?baseVersion=${payment.version + 1}`,
      w.bob.cookies,
    );
    expect(deleted.status).toBe(204);
    expect(await balance(w.ana, anaPesos)).toBe('0');
    expect(await paymentIds(w.ana)).toEqual([]);
  });

  it('works in dollars, and the net worth flows add up to the same balance', async () => {
    const dollars = await newAccount(connection.pool, w.ana.id, false, 'USD');
    const payment = await paid(w.bob, { currency: 'USD', amount: '1234567' });
    await choose(w.ana, payment.id, { accountId: dollars });

    expect(await balance(w.ana, dollars)).toBe('1234567');
    const flows = await new DrizzleAccountFlowReader(connection.db).accountFlows(
      await readScope(w.ana.id),
      {
        start: new Date('2027-01-01T00:00:00Z'),
        end: new Date('2027-02-01T00:00:00Z'),
        timeZone: 'UTC',
        points: [],
      },
    );
    expect(flows.baseline.USD).toBe(1_234_567n);
  });

  it('keeps an account that received a payment from being deleted', async () => {
    const payment = await paid(w.bob);
    await choose(w.ana, payment.id, { accountId: anaPesos });
    const response = await call(w.api.app, 'delete', `/accounts/${anaPesos}`, w.ana.cookies);
    expect(response.status).toBe(409);
  });

  it('cannot be stored twice for the same payment', async () => {
    const payment = await paid(w.ana, { accountId: anaPesos });
    await expect(
      connection.pool.query('update group_settlements set receiver_account_id = $1 where id = $2', [
        anaPesos,
        payment.id,
      ]),
    ).rejects.toMatchObject({ constraint: 'group_settlements_receiver_account_once_check' });
  });
});

describe('what is refused', () => {
  it('refuses an account of somebody else, of another currency, archived or unknown', async () => {
    const payment = await paid(w.bob);
    const refused = [
      bobPesos,
      await newAccount(connection.pool, w.ana.id, false, 'USD'),
      await newAccount(connection.pool, w.ana.id, true),
      randomUUID(),
    ];
    for (const accountId of refused) {
      const response = await choose(w.ana, payment.id, { accountId });
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.status).toBeLessThan(500);
    }
    expect((await read(w.ana, payment.id)).receiverAccountId).toBeNull();
  });

  it('answers 404 to the payer, to a third member and to somebody outside the group', async () => {
    const payment = await paid(w.bob);
    const outsider = await w.api.makeUser('outsider');
    for (const user of [w.bob, w.carol, outsider]) {
      const own = await newAccount(connection.pool, user.id);
      expect((await choose(user, payment.id, { accountId: own })).status).toBe(404);
    }
    expect((await choose(w.ana, randomUUID(), { accountId: anaPesos })).status).toBe(404);
  });

  it.each([{}, { accountId: 'caja' }, { accountId: null, amount: '1' }])(
    'refuses the body %j',
    async (body) => {
      const payment = await paid(w.bob);
      expect((await choose(w.ana, payment.id, body)).status).toBe(400);
    },
  );
});

describe('what each person sees', () => {
  it('shows only their own account', async () => {
    const payment = await paid(w.bob, { accountId: bobPesos });
    const chosen = await choose(w.ana, payment.id, { accountId: anaPesos });
    expect(JSON.stringify(chosen.body)).not.toContain(bobPesos);

    for (const path of [`/${payment.id}`, '']) {
      const bodyFor = async (user: TestUser) =>
        JSON.stringify(
          (await call(w.api.app, 'get', `/groups/${w.groupId}/settlements${path}`, user.cookies))
            .body,
        );
      const ana = await bodyFor(w.ana);
      expect(ana).toContain(anaPesos);
      expect(ana).not.toContain(bobPesos);
      const bob = await bodyFor(w.bob);
      expect(bob).toContain(bobPesos);
      expect(bob).not.toContain(anaPesos);
      const carol = await bodyFor(w.carol);
      expect(carol).not.toContain(anaPesos);
      expect(carol).not.toContain(bobPesos);
    }
    expect((await read(w.bob, payment.id)).receiverAccountId).toBeUndefined();
    expect((await read(w.carol, payment.id)).accountId).toBeNull();
  });

  it('says nothing of the choice in the activity of the group nor to whoever edits the payment', async () => {
    const payment = await paid(w.bob);
    await choose(w.ana, payment.id, { accountId: anaPesos });
    const activity = await call(w.api.app, 'get', `/groups/${w.groupId}/activity`, w.bob.cookies);
    expect(activity.status).toBe(200);
    expect(JSON.stringify(activity.body)).not.toContain(anaPesos);
    expect((await read(w.bob, payment.id)).version).toBe(payment.version);
  });

  it('lists as missing an account only what somebody else recorded and was not answered', async () => {
    const pending = await paid(w.bob);
    const answered = await paid(w.bob);
    await choose(w.ana, answered.id, { accountId: anaPesos });
    await paid(w.ana);
    const missing = async (user: TestUser) =>
      settlementPageSchema
        .parse(
          (
            await call(
              w.api.app,
              'get',
              `/groups/${w.groupId}/settlements?missingAccount=true`,
              user.cookies,
            )
          ).body,
        )
        .items.map((item) => item.id);
    expect(await missing(w.ana)).toEqual([pending.id]);
    expect(await missing(w.bob)).toEqual([]);
  });
});

describe('the received payment among the movements', () => {
  it('appears once, with the group and the payer, whoever recorded it', async () => {
    const byBob = await paid(w.bob, { accountId: bobPesos });
    expect(await paymentIds(w.ana)).toEqual([]);
    await choose(w.ana, byBob.id, { accountId: anaPesos });
    const byAna = await paid(w.ana, {
      accountId: anaPesos,
      occurredAt: '2026-10-09T10:00:00.000Z',
    });

    const list = await movements(w.ana);
    expect(list.groupPayments.map((payment) => payment.id)).toEqual([byBob.id, byAna.id]);
    expect(list.groupPayments[0]).toMatchObject({
      groupId: w.groupId,
      accountId: anaPesos,
      currency: 'ARS',
      amount: AMOUNT,
      occurredAt: OCCURRED_AT,
    });
    expect(list).toMatchObject({ items: [], total: 0 });
    expect(await paymentIds(w.bob)).toEqual([]);
    expect(await paymentIds(w.carol)).toEqual([]);
  });

  it('follows the filters of the list', async () => {
    const payment = await paid(w.bob);
    await choose(w.ana, payment.id, { accountId: anaPesos });
    const other = await newAccount(connection.pool, w.ana.id);
    const shown = [`&accountId=${anaPesos}`, '&type=income', '&from=2026-10-10&to=2026-10-10'];
    const hidden = [
      `&accountId=${other}`,
      '&type=expense',
      '&type=transfer',
      '&from=2026-10-11',
      '&to=2026-10-09',
      `&categoryId=${randomUUID()}`,
      '&tag=viaje',
      '&q=zzzz',
    ];
    for (const query of shown) expect(await paymentIds(w.ana, query), query).toEqual([payment.id]);
    for (const query of hidden) expect(await paymentIds(w.ana, query), query).toEqual([]);
  });

  it('answers every payment in exactly one page of movements', async () => {
    const category = await connection.pool.query<{ id: string }>(
      `insert into categories (owner_id, kind, name, icon, color)
       values ($1, 'expense', 'Varios', 'wallet', 'blue') returning id`,
      [w.ana.id],
    );
    const ids: string[] = [];
    for (const day of ['05', '06', '07', '08', '09']) {
      const created = await call(w.api.app, 'post', '/movements', w.ana.cookies, {
        ...movementBody({
          type: 'expense',
          accountId: anaPesos,
          categoryId: category.rows[0]?.id ?? '',
          amount: '1000',
        }),
        occurredAt: `2026-10-${day}T10:00:00.000Z`,
      });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      // One at the very instant of the movement and one later the same day.
      for (const time of ['10:00', '15:30']) {
        const payment = await paid(w.ana, {
          accountId: anaPesos,
          occurredAt: `2026-10-${day}T${time}:00.000Z`,
        });
        ids.push(payment.id);
      }
    }
    for (const limit of [1, 2, 3, 5]) {
      const seen: string[] = [];
      for (let offset = 0; offset < 5 + limit; offset += limit) {
        seen.push(...(await paymentIds(w.ana, `&limit=${limit}&offset=${offset}`)));
      }
      expect(seen, `limit ${limit}`).toEqual([...ids].reverse());
    }
  });

  it('keeps the line, without the link, after leaving the group', async () => {
    const payment = await paid(w.bob);
    await choose(w.ana, payment.id, { accountId: anaPesos });
    await connection.pool.query('update group_members set left_at = now() where id = $1', [
      w.anaMember,
    ]);
    const [line] = (await movements(w.ana)).groupPayments;
    expect(line).toMatchObject({ id: payment.id, groupId: null });
  });
});
