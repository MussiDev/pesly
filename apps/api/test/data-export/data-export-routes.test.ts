import { dataExportResponseSchema, type DataExportResponse } from '@pesly/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDataExportRoutes } from '../../src/data-export';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { createLogger } from '../../src/shared/logging/logger';
import { createIdentityHarness } from '../helpers/identity-harness';
import { cookieHeader, seedUser, sessionFrom, signIn } from '../helpers/session-client';
import { testDatabaseUrl } from '../helpers/test-database';
import { trustedHeaders } from '../helpers/test-env';
import {
  newGroup,
  newGroupCategory,
  newInstallmentPurchase,
  newMember,
} from '../reports/flow-fixtures';

let connection: DatabaseConnection;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});

afterAll(async () => {
  await connection.pool.end();
});

const PASSWORD = 'a long enough passphrase';
const BA = 'America/Argentina/Buenos_Aires';
/** 2026-12-19 12:00 in Buenos Aires. */
const NOW = new Date('2026-12-19T15:00:00.000Z');
const SECRET_NOTE = 'secret-note-text';
let sequence = 0;

async function insert(sql: string, values: unknown[]): Promise<string> {
  const result = await connection.pool.query<{ id: string }>(`${sql} returning id`, values);
  const id = result.rows[0]?.id;
  if (id === undefined) throw new Error('insert returned no id');
  return id;
}

async function expense(
  ownerId: string,
  accountId: string,
  categoryId: string,
  amount: bigint,
  occurredAt: string,
  note: string | null = null,
): Promise<string> {
  return insert(
    `insert into movements (owner_id, type, account_id, category_id, amount, occurred_at, note, rate, rate_source)
     values ($1, 'expense', $2, $3, $4, $5, $6, 14500000, 'manual')`,
    [ownerId, accountId, categoryId, amount.toString(), occurredAt, note],
  );
}

async function seedOwnedData(ownerId: string, label: string) {
  const bank = await insert(
    `insert into accounts (owner_id, name, type, currency, opening_balance, include_in_available)
     values ($1, $2, 'bank_account', 'ARS', 5000, true)`,
    [ownerId, `${label} bank`],
  );
  const cardArs = await insert(
    `insert into accounts (owner_id, name, type, currency, opening_balance, include_in_available)
     values ($1, $2, 'credit_card', 'ARS', 0, false)`,
    [ownerId, `${label} visa ARS`],
  );
  const cardUsd = await insert(
    `insert into accounts (owner_id, name, type, currency, opening_balance, include_in_available)
     values ($1, $2, 'credit_card', 'USD', 0, false)`,
    [ownerId, `${label} visa USD`],
  );
  const food = await insert(
    `insert into categories (owner_id, kind, icon, color, name) values ($1, 'expense', 'utensils', 'red', $2)`,
    [ownerId, `${label} food`],
  );
  const delivery = await insert(
    `insert into categories (owner_id, kind, icon, color, name, parent_id)
     values ($1, 'expense', 'utensils', 'red', $2, $3)`,
    [ownerId, `${label} delivery`, food],
  );
  const card = await insert(
    `insert into credit_cards (owner_id, name, closing_day, due_day, ars_account_id, usd_account_id)
     values ($1, $2, 20, 5, $3, $4)`,
    [ownerId, `${label} visa`, cardArs, cardUsd],
  );
  return { bank, cardArs, cardUsd, food, delivery, card };
}

function setup() {
  sequence += 1;
  const lines: string[] = [];
  const logger = createLogger({
    level: 'debug',
    destination: { write: (line: string) => lines.push(line) },
  });
  const harness = createIdentityHarness(connection, {
    realSessions: true,
    routerFactories: [
      createDataExportRoutes({ db: connection.db, logger, clock: { now: () => NOW } }),
    ],
  });
  const addUser = async (name: string, options: { verified?: boolean } = {}) => {
    const email = `${name}-${sequence}@export.test`;
    const id = await seedUser(connection, { email, password: PASSWORD, timeZone: BA, ...options });
    const cookies = sessionFrom(await signIn(harness.app, email, PASSWORD));
    return { id, email, cookies };
  };
  return { app: harness.app, lines, addUser };
}

async function exportOf(
  app: Parameters<typeof request>[0],
  cookies: Parameters<typeof cookieHeader>[0],
  query = '',
): Promise<DataExportResponse> {
  const response = await request(app)
    .get(`/data-export${query}`)
    .set(trustedHeaders)
    .set('Cookie', cookieHeader(cookies));
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  return dataExportResponseSchema.parse(response.body);
}

describe('GET /data-export', () => {
  it('exports every section of the last 3 months in the user zone (AC-02, AC-03, AC-04)', async () => {
    const s = setup();
    const ana = await s.addUser('ana');
    const own = await seedOwnedData(ana.id, 'ana');

    // 2026-09-01 00:30 in Buenos Aires: inside; 2026-08-31 23:30 there: outside.
    const inside = await expense(
      ana.id,
      own.bank,
      own.delivery,
      123456n,
      '2026-09-01T03:30:00Z',
      'first',
    );
    const outside = await expense(ana.id, own.bank, own.delivery, 999n, '2026-09-01T02:30:00Z');
    const tag = await insert(`insert into tags (owner_id, name) values ($1, 'viaje')`, [ana.id]);
    await connection.pool.query(
      `insert into movement_tags (movement_id, tag_id, owner_id, position) values ($1, $2, $3, 0)`,
      [inside, tag, ana.id],
    );
    await expense(ana.id, own.cardArs, own.food, 50000n, '2026-12-10T15:00:00Z');

    await connection.pool.query(
      `insert into credit_card_statements (card_id, owner_id, period, closing_date, due_date)
       values ($1, $2, '2026-08', '2026-08-20', '2026-09-05'), ($1, $2, '2026-11', '2026-11-20', '2026-12-05'),
              ($1, $2, '2026-06', '2026-06-20', '2026-07-05')`,
      [own.card, ana.id],
    );
    const purchase = await insert(
      `insert into installment_purchases (owner_id, card_id, category_id, total_amount, installment_count, purchased_on, note)
       values ($1, $2, $3, 300000, 3, '2026-10-01', 'tv')`,
      [ana.id, own.card, own.food],
    );
    await connection.pool.query(
      `insert into installments (purchase_id, owner_id, number, period, amount)
       values ($1, $2, 1, '2026-10', 100000), ($1, $2, 2, '2026-11', 100000), ($1, $2, 3, '2026-12', 100000)`,
      [purchase, ana.id],
    );
    const oldPurchase = await insert(
      `insert into installment_purchases (owner_id, card_id, category_id, total_amount, installment_count, purchased_on)
       values ($1, $2, $3, 20000, 2, '2026-01-10')`,
      [ana.id, own.card, own.food],
    );
    await connection.pool.query(
      `insert into installments (purchase_id, owner_id, number, period, amount)
       values ($1, $2, 1, '2026-01', 10000), ($1, $2, 2, '2026-02', 10000)`,
      [oldPurchase, ana.id],
    );

    await connection.pool.query(
      `insert into recurring_payments (owner_id, name, amount, account_id, category_id, frequency, day_of_month, start_date, mode, schedule_from)
       values ($1, 'Netflix', 899900, $2, $3, 'monthly', 10, '2026-01-10', 'automatic', '2026-01-10')`,
      [ana.id, own.bank, own.food],
    );
    const budget = await insert(`insert into budgets (owner_id, currency) values ($1, 'ARS')`, [
      ana.id,
    ]);
    await insert(
      `insert into budget_versions (budget_id, owner_id, effective_from, name, amount)
       values ($1, $2, '2026-01-01', 'Old', 100)`,
      [budget, ana.id],
    );
    const current = await insert(
      `insert into budget_versions (budget_id, owner_id, effective_from, name, amount)
       values ($1, $2, '2026-11-01', 'Food', 20000000)`,
      [budget, ana.id],
    );
    await insert(
      `insert into budget_versions (budget_id, owner_id, effective_from, name, amount)
       values ($1, $2, '2027-01-01', 'Future', 1)`,
      [budget, ana.id],
    );
    await connection.pool.query(
      `insert into budget_version_categories (version_id, owner_id, category_id) values ($1, $2, $3)`,
      [current, ana.id, own.food],
    );

    const file = await exportOf(s.app, ana.cookies);

    expect(file).toMatchObject({
      format: 'pesly-export',
      version: 1,
      generatedAt: NOW.toISOString(),
      timeZone: BA,
      from: '2026-09-01',
      to: '2026-12-19',
      months: 3,
      profile: { language: 'es', timeZone: BA, displayCurrency: 'ARS', defaultRateType: 'mep' },
    });
    expect(file.accounts.map((account) => account.name)).toEqual([
      'ana bank',
      'ana visa ARS',
      'ana visa USD',
    ]);
    expect(file.accounts[0]).toMatchObject({ openingBalance: '5000', archived: false });
    expect(file.categories.find((c) => c.id === own.delivery)?.parentId).toBe(own.food);

    const ids = file.movements.map((movement) => movement.id);
    expect(ids).toContain(inside);
    expect(ids).not.toContain(outside);
    expect(file.movements.find((movement) => movement.id === inside)).toMatchObject({
      type: 'expense',
      amount: '123456',
      currency: 'ARS',
      rate: '14500000',
      note: 'first',
      tags: ['viaje'],
      groupExpensePayment: false,
    });

    expect(file.creditCards).toHaveLength(1);
    expect(file.statements.map((statement) => statement.period)).toEqual(['2026-08', '2026-11']);
    expect(file.installmentPurchases).toHaveLength(1);
    expect(file.installmentPurchases[0]).toMatchObject({
      id: purchase,
      totalAmount: '300000',
      note: 'tv',
      cancelled: false,
    });
    expect(file.installmentPurchases[0]?.installments.map((i) => i.period)).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(file.recurringPayments).toEqual([
      expect.objectContaining({ name: 'Netflix', amount: '899900', frequency: 'monthly' }),
    ]);
    expect(file.budgets).toEqual([
      {
        id: budget,
        name: 'Food',
        currency: 'ARS',
        amount: '20000000',
        rollover: false,
        effectiveFrom: '2026-11-01',
        categoryIds: [own.food],
      },
    ]);
  });

  it('honours the months value', async () => {
    const s = setup();
    const ana = await s.addUser('ana');
    const own = await seedOwnedData(ana.id, 'ana');
    const august = await expense(ana.id, own.bank, own.food, 100n, '2026-08-15T15:00:00Z');

    expect((await exportOf(s.app, ana.cookies, '?months=1')).from).toBe('2026-11-01');
    const year = await exportOf(s.app, ana.cookies, '?months=12');
    expect(year.from).toBe('2025-12-01');
    expect(year.movements.map((movement) => movement.id)).toContain(august);
  });

  it('holds only the caller data and their own share of a group expense (AC-07)', async () => {
    const s = setup();
    const ana = await s.addUser('ana');
    const bob = await s.addUser('bob');
    const anaOwn = await seedOwnedData(ana.id, 'ana');
    const bobOwn = await seedOwnedData(bob.id, 'bob');
    const bobMovement = await expense(
      bob.id,
      bobOwn.bank,
      bobOwn.food,
      777n,
      '2026-12-01T15:00:00Z',
    );

    const group = await insert(
      `insert into groups (name, default_rate_type) values ('Casa', 'mep')`,
      [],
    );
    const anaMember = await insert(
      `insert into group_members (group_id, user_id) values ($1, $2)`,
      [group, ana.id],
    );
    const bobMember = await insert(
      `insert into group_members (group_id, user_id) values ($1, $2)`,
      [group, bob.id],
    );
    const groupCategory = await insert(
      `insert into group_categories (group_id, icon, color, name) values ($1, 'home', 'red', 'Super')`,
      [group],
    );
    const payment = await expense(
      ana.id,
      anaOwn.bank,
      anaOwn.food,
      300000n,
      '2026-12-12T15:00:00Z',
    );
    const paid = await insert(
      `insert into group_expenses (group_id, payer_member_id, created_by_member_id, amount, currency, occurred_at,
         category_id, description, split_mode, payer_movement_id)
       values ($1, $2, $2, 300000, 'ARS', '2026-12-12T15:00:00Z', $3, 'Super', 'exact', $4)`,
      [group, anaMember, groupCategory, payment],
    );
    const owed = await insert(
      `insert into group_expenses (group_id, payer_member_id, created_by_member_id, amount, currency, occurred_at,
         category_id, description, split_mode)
       values ($1, $2, $2, 50000, 'ARS', '2026-12-13T15:00:00Z', $3, 'Pizza', 'exact')`,
      [group, bobMember, groupCategory],
    );
    const bobOnly = await insert(
      `insert into group_expenses (group_id, payer_member_id, created_by_member_id, amount, currency, occurred_at,
         category_id, description, split_mode)
       values ($1, $2, $2, 1000, 'ARS', '2026-12-14T15:00:00Z', $3, 'Bob only', 'exact')`,
      [group, bobMember, groupCategory],
    );
    await connection.pool.query(
      `insert into group_expense_shares (expense_id, member_id, group_id, amount)
       values ($1, $3, $5, 100000), ($1, $4, $5, 200000), ($2, $3, $5, 20000), ($2, $4, $5, 30000),
              ($6, $4, $5, 1000)`,
      [paid, owed, anaMember, bobMember, group, bobOnly],
    );

    const file = await exportOf(s.app, ana.cookies);

    expect(file.movements.map((movement) => movement.id)).not.toContain(bobMovement);
    expect(file.accounts.every((account) => account.name.startsWith('ana'))).toBe(true);
    expect(file.categories.every((category) => category.name?.startsWith('ana'))).toBe(true);
    expect(file.creditCards.map((card) => card.id)).toEqual([anaOwn.card]);
    expect(file.movements.find((movement) => movement.id === payment)?.groupExpensePayment).toBe(
      true,
    );
    expect(file.groupExpenses).toEqual([
      expect.objectContaining({
        id: paid,
        groupName: 'Casa',
        categoryName: 'Super',
        amount: '300000',
        myShare: '100000',
        paidByMe: true,
      }),
      expect.objectContaining({ id: owed, amount: '50000', myShare: '20000', paidByMe: false }),
    ]);
    expect(JSON.stringify(file)).not.toContain('200000');
    expect(JSON.stringify(file)).not.toContain('30000"');
  });

  it('says which installment the caller sent, and never one of another member', async () => {
    const s = setup();
    const ana = await s.addUser('ana');
    const bob = await s.addUser('bob');
    const own = await seedOwnedData(ana.id, 'ana');
    const purchaseId = await newInstallmentPurchase(connection.pool, {
      ownerId: ana.id,
      cardId: own.card,
      categoryId: own.food,
      installments: [
        { period: '2026-11', amount: 40000n },
        { period: '2026-12', amount: 40000n },
      ],
    });
    const group = await newGroup(connection.pool);
    const anaMember = await newMember(connection.pool, group, ana.id);
    const bobMember = await newMember(connection.pool, group, bob.id);
    const category = await newGroupCategory(connection.pool, group, { name: 'Casa' });
    const sent = await insert(
      `insert into group_expenses (group_id, payer_member_id, created_by_member_id, amount, currency, occurred_at,
         category_id, description, split_mode, installment_purchase_id, installment_number)
       values ($1, $2, $2, 40000, 'ARS', '2026-12-12T15:00:00Z', $3, 'Sofa', 'exact', $4, 2)`,
      [group, anaMember, category, purchaseId],
    );
    await connection.pool.query(
      `insert into group_expense_shares (expense_id, member_id, group_id, amount)
       values ($1, $2, $4, 15000), ($1, $3, $4, 25000)`,
      [sent, anaMember, bobMember, group],
    );

    const mine = await exportOf(s.app, ana.cookies);
    expect(mine.groupExpenses).toEqual([
      expect.objectContaining({ id: sent, installment: { purchaseId, number: 2 } }),
    ]);
    const theirs = await exportOf(s.app, bob.cookies);
    expect(theirs.groupExpenses.map((item) => item.id)).toEqual([sent]);
    expect(JSON.stringify(theirs)).not.toContain(purchaseId);
  });

  it('never holds the email, the password hash or a token (AC-08) and logs no note (NFR-04)', async () => {
    const s = setup();
    const ana = await s.addUser('ana');
    const own = await seedOwnedData(ana.id, 'ana');
    await expense(ana.id, own.bank, own.food, 100n, '2026-12-01T15:00:00Z', SECRET_NOTE);

    const file = await exportOf(s.app, ana.cookies);
    const text = JSON.stringify(file);
    expect(text).not.toContain(ana.email);
    expect(text).not.toMatch(/argon|\$2[aby]\$|password|token/i);
    expect(text).toContain(SECRET_NOTE);

    const logged = s.lines.join('\n');
    expect(logged).toContain('data export read');
    expect(logged).not.toContain(SECRET_NOTE);
    expect(logged).not.toContain('ana bank');
  });

  it.each(['?months=2', '?months=0', '?months=24', '?months=abc', '?months=3&extra=1'])(
    'rejects %s with 400 VALIDATION_FAILED (AC-09)',
    async (query) => {
      const s = setup();
      const ana = await s.addUser('ana');
      const response = await request(s.app)
        .get(`/data-export${query}`)
        .set(trustedHeaders)
        .set('Cookie', cookieHeader(ana.cookies));
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    },
  );

  it('answers 401 without a session and 403 with an unverified email', async () => {
    const s = setup();
    const anonymous = await request(s.app).get('/data-export').set(trustedHeaders);
    expect(anonymous.status).toBe(401);

    const eve = await s.addUser('eve', { verified: false });
    const unverified = await request(s.app)
      .get('/data-export')
      .set(trustedHeaders)
      .set('Cookie', cookieHeader(eve.cookies));
    expect(unverified.status).toBe(403);
  });
});

describe('a period given as two dates', () => {
  it('holds only the days between them, and the goals with their entries', async () => {
    const s = setup();
    const ana = await s.addUser('ana');
    const own = await seedOwnedData(ana.id, 'ana');
    await expense(ana.id, own.bank, own.food, 100n, '2026-10-01T02:59:00Z');
    const first = await expense(ana.id, own.bank, own.food, 200n, '2026-10-01T03:00:00Z');
    const last = await expense(ana.id, own.bank, own.food, 300n, '2026-11-01T02:59:00Z');
    await expense(ana.id, own.bank, own.food, 400n, '2026-11-01T03:00:00Z');
    const goal = await insert(
      "insert into goals (owner_id, name, target_amount, currency) values ($1, 'Trip', 90000, 'USD')",
      [ana.id],
    );
    await insert(
      "insert into goal_entries (goal_id, owner_id, kind, amount) values ($1, $2, 'contribution', 1500)",
      [goal, ana.id],
    );

    const data = await exportOf(s.app, ana.cookies, '?from=2026-10-01&to=2026-10-31');

    expect(data).toMatchObject({ from: '2026-10-01', to: '2026-10-31', months: null });
    expect(data.movements.map((movement) => movement.id)).toEqual([first, last]);
    expect(data.goals).toMatchObject([
      { name: 'Trip', targetAmount: '90000', entries: [{ kind: 'contribution', amount: '1500' }] },
    ]);
  });

  it('ends today when the end is later', async () => {
    const s = setup();
    const ana = await s.addUser('ana');
    expect((await exportOf(s.app, ana.cookies, '?from=2026-12-01&to=2026-12-31')).to).toBe(
      '2026-12-19',
    );
  });

  it.each([
    '?from=2026-10-01',
    '?from=2026-10-31&to=2026-10-01',
    '?from=2024-01-01&to=2026-10-01',
    '?from=2026-12-25&to=2026-12-31',
    '?from=nope&to=2026-10-01',
  ])('answers 400 for %s (sad path)', async (query) => {
    const s = setup();
    const ana = await s.addUser('ana');
    const response = await request(s.app)
      .get(`/data-export${query}`)
      .set('Cookie', cookieHeader(ana.cookies));
    expect(response.status).toBe(400);
  });
});

describe('/data-export/recent', () => {
  const TAKEN = {
    from: '2026-10-01',
    to: '2026-10-31',
    sections: ['movements', 'goals'],
    format: 'csv',
  };
  type App = Parameters<typeof request>[0];
  type Cookies = Parameters<typeof cookieHeader>[0];
  const record = (app: App, cookies: Cookies, body: object) =>
    request(app)
      .post('/data-export/recent')
      .set(trustedHeaders)
      .set('Cookie', cookieHeader(cookies))
      .send(body);
  const recent = (app: App, cookies: Cookies) =>
    request(app).get('/data-export/recent').set('Cookie', cookieHeader(cookies));

  it('keeps the last ten of each user, the newest first', async () => {
    const s = setup();
    const ana = await s.addUser('ana');
    const bob = await s.addUser('bob');
    for (let day = 10; day < 22; day += 1) {
      const response = await record(s.app, ana.cookies, { ...TAKEN, to: `2026-10-${String(day)}` });
      expect(response.status).toBe(201);
    }

    const { exports } = (await recent(s.app, ana.cookies)).body as { exports: { to: string }[] };

    expect(exports).toHaveLength(10);
    expect(exports[0]).toMatchObject({ ...TAKEN, to: '2026-10-21' });
    expect(exports.at(-1)?.to).toBe('2026-10-12');
    expect((await recent(s.app, bob.cookies)).body).toEqual({ exports: [] });
  });

  it.each([
    { sections: [] },
    { sections: ['movements', 'movements'] },
    { sections: ['passwords'] },
    { format: 'pdf' },
    { from: '2026-11-01' },
  ])('answers 400 for %j (sad path)', async (change) => {
    const s = setup();
    const ana = await s.addUser('ana');
    expect((await record(s.app, ana.cookies, { ...TAKEN, ...change })).status).toBe(400);
  });

  it('answers 401 without a session (sad path)', async () => {
    const s = setup();
    expect((await recent(s.app, {})).status).toBe(401);
    expect((await record(s.app, {}, TAKEN)).status).toBe(401);
  });
});
