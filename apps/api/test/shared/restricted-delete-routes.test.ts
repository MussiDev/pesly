import { randomUUID } from 'node:crypto';
import { accountResponseSchema, categoryResponseSchema } from '@pesly/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAccountRoutes } from '../../src/accounts';
import { createCategoryRoutes } from '../../src/categories';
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

/**
 * Deleting something another row still references, with the use-case pre-checks left at their
 * defaults, so the database's own refusal is what gets mapped. PostgreSQL 18 reports it as 23001
 * and older servers as 23503; each cause answers its own code.
 */
let connection: DatabaseConnection;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});

afterAll(async () => {
  await connection.pool.end();
});

const PASSWORD = 'a long enough passphrase';

async function setup() {
  const logger = createLogger({ level: 'silent', destination: { write: () => undefined } });
  const harness = createIdentityHarness(connection, {
    realSessions: true,
    routerFactories: [
      createAccountRoutes({ db: connection.db, logger }),
      createCategoryRoutes({ db: connection.db, logger }),
    ],
  });
  const email = `${randomUUID()}@restricted-delete.test`;
  const ownerId = await seedUser(connection, { email, password: PASSWORD });
  const cookies: SessionCookies = sessionFrom(await signIn(harness.app, email, PASSWORD));

  const post = async (path: string, body: Record<string, unknown>): Promise<unknown> => {
    const response = await request(harness.app)
      .post(path)
      .set(trustedHeaders)
      .set('Cookie', cookieHeader(cookies))
      .send(body);
    expect(response.status).toBe(201);
    return response.body as unknown;
  };

  return {
    ownerId,
    account: async (currency: 'ARS' | 'USD' = 'ARS') =>
      accountResponseSchema.parse(
        await post('/accounts', { name: randomUUID(), type: 'cash', currency }),
      ).id,
    category: async (parentId?: string) =>
      categoryResponseSchema.parse(
        await post('/categories', {
          name: randomUUID().slice(0, 20),
          kind: 'expense',
          icon: 'paw-print',
          color: 'teal',
          ...(parentId ? { parentId } : {}),
        }),
      ).id,
    remove: (path: string) =>
      request(harness.app)
        .delete(path)
        .set(trustedHeaders)
        .set('Cookie', cookieHeader(cookies))
        .send(),
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function insertId(text: string, values: unknown[]): Promise<string> {
  const result = await connection.pool.query<{ id: string }>(`${text} returning id`, values);
  return result.rows[0]?.id ?? '';
}

async function expense(s: Setup, accountId: string, categoryId: string): Promise<void> {
  await connection.pool.query(
    `insert into movements (owner_id, type, account_id, category_id, amount, occurred_at, rate, rate_source)
     values ($1, 'expense', $2, $3, 100, '2026-01-10', 14000000, 'manual')`,
    [s.ownerId, accountId, categoryId],
  );
}

async function card(s: Setup, ars: string, usd: string): Promise<string> {
  return insertId(
    `insert into credit_cards (owner_id, name, closing_day, due_day, ars_account_id, usd_account_id)
     values ($1, 'Card', 24, 5, $2, $3)`,
    [s.ownerId, ars, usd],
  );
}

async function recurring(s: Setup, accountId: string, categoryId: string): Promise<void> {
  await connection.pool.query(
    `insert into recurring_payments (owner_id, name, amount, account_id, category_id, frequency, day_of_month, start_date, mode, schedule_from)
     values ($1, 'Rent', 100, $2, $3, 'monthly', 10, '2026-01-10', 'automatic', '2026-01-10')`,
    [s.ownerId, accountId, categoryId],
  );
}

describe('DELETE /accounts/:id refused by the database', () => {
  const causes: [string, string, (s: Setup, accountId: string) => Promise<void>][] = [
    [
      'a movement from it',
      'ACCOUNT_HAS_MOVEMENTS',
      async (s, id) => expense(s, id, await s.category()),
    ],
    [
      'a transfer into it',
      'ACCOUNT_HAS_MOVEMENTS',
      async (s, id) => {
        await connection.pool.query(
          `insert into movements (owner_id, type, account_id, destination_account_id, amount, destination_amount, occurred_at)
           values ($1, 'transfer', $2, $3, 100, 100, '2026-01-10')`,
          [s.ownerId, await s.account(), id],
        );
      },
    ],
    [
      'a savings goal',
      'ACCOUNT_LINKED_TO_GOAL',
      async (s, id) => {
        await connection.pool.query(
          `insert into goals (owner_id, name, target_amount, currency, linked_account_id)
           values ($1, 'Trip', 1000, 'ARS', $2)`,
          [s.ownerId, id],
        );
      },
    ],
    [
      'a recurring payment',
      'ACCOUNT_USED_BY_RECURRING',
      async (s, id) => recurring(s, id, await s.category()),
    ],
    [
      'a credit card',
      'ACCOUNT_LINKED_TO_CARD',
      async (s, id) => {
        await card(s, id, await s.account('USD'));
      },
    ],
  ];

  it.each(causes)('answers 409 for %s: %s, and keeps the account', async (_cause, code, use) => {
    const s = await setup();
    const id = await s.account();
    await use(s, id);

    const response = await s.remove(`/accounts/${id}`);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ code });
    const rows = await connection.pool.query('select 1 from accounts where id = $1', [id]);
    expect(rows.rowCount).toBe(1);
  });
});

describe('DELETE /categories/:id refused by the database or its children', () => {
  const causes: [string, string, (s: Setup, categoryId: string) => Promise<void>][] = [
    ['a movement', 'CATEGORY_IN_USE', async (s, id) => expense(s, await s.account(), id)],
    [
      'an installment purchase',
      'CATEGORY_IN_USE',
      async (s, id) => {
        const cardId = await card(s, await s.account(), await s.account('USD'));
        await connection.pool.query(
          `insert into installment_purchases (owner_id, card_id, category_id, total_amount, currency, installment_count, purchased_on)
           values ($1, $2, $3, 1000, 'ARS', 2, '2026-01-01')`,
          [s.ownerId, cardId, id],
        );
      },
    ],
    [
      'a recurring payment',
      'CATEGORY_USED_BY_RECURRING',
      async (s, id) => recurring(s, await s.account(), id),
    ],
    [
      'a budget',
      'CATEGORY_USED_BY_BUDGET',
      async (s, id) => {
        const budgetId = await insertId(
          `insert into budgets (owner_id, currency) values ($1, 'ARS')`,
          [s.ownerId],
        );
        const versionId = await insertId(
          `insert into budget_versions (budget_id, owner_id, effective_from, name, amount)
           values ($1, $2, '2026-01-01', 'Food', 100)`,
          [budgetId, s.ownerId],
        );
        await connection.pool.query(
          `insert into budget_version_categories (version_id, owner_id, category_id, kind)
           values ($1, $2, $3, 'expense')`,
          [versionId, s.ownerId, id],
        );
      },
    ],
    [
      'a subcategory',
      'CATEGORY_HAS_SUBCATEGORIES',
      async (s, id) => {
        await s.category(id);
      },
    ],
  ];

  it.each(causes)('answers 409 for %s: %s, and keeps the category', async (_cause, code, use) => {
    const s = await setup();
    const id = await s.category();
    await use(s, id);

    const response = await s.remove(`/categories/${id}`);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ code });
    const rows = await connection.pool.query('select 1 from categories where id = $1', [id]);
    expect(rows.rowCount).toBe(1);
  });
});
