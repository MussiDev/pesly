import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { migrationsFolder, runMigrations } from '../../src/shared/db/migrate';
import { ensureTestDatabase, testDatabaseUrl } from '../helpers/test-database';

const TAG = '0047_group_expense_installment';
const HOOK_TIMEOUT_MS = 30_000;

const throwawayUrl = (() => {
  const url = new URL(testDatabaseUrl);
  const testName = url.pathname.replace(/^\//, '').replace(/_test$/, '');
  url.pathname = `/${testName}_group_installment_migration_test`;
  return url.toString();
})();

let client: pg.Client;

async function emptyTheDatabase(): Promise<void> {
  await client.query('drop schema if exists drizzle cascade');
  await client.query('drop schema if exists public cascade');
  await client.query('create schema public');
}

beforeAll(async () => {
  await ensureTestDatabase(throwawayUrl);
  client = new pg.Client({ connectionString: throwawayUrl });
  await client.connect();
  await emptyTheDatabase();
  await runMigrations(throwawayUrl);
}, HOOK_TIMEOUT_MS);

afterAll(async () => {
  await emptyTheDatabase();
  await client.end();
}, HOOK_TIMEOUT_MS);

const idOf = async (query: string, values: unknown[] = []): Promise<string> =>
  (await client.query<{ id: string }>(query, values)).rows[0]?.id ?? '';

const expenses = async () =>
  (
    await client.query<Record<string, unknown>>(
      `select to_jsonb(t) - 'installment_purchase_id' - 'installment_number' as expense
         from group_expenses t order by id`,
    )
  ).rows;

async function columns(): Promise<string[]> {
  const result = await client.query<{ column_name: string }>(
    `select column_name from information_schema.columns
      where table_name = 'group_expenses' and column_name like 'installment%' order by 1`,
  );
  return result.rows.map((row) => row.column_name);
}

/** A group expense as the previous release stores it. */
async function seedExpense(): Promise<string> {
  const group = await idOf(
    "insert into groups (name, default_rate_type) values ('Casa', 'blue') returning id",
  );
  const member = await idOf(
    "insert into group_members (group_id, display_name) values ($1, 'Pedro') returning id",
    [group],
  );
  const category = await idOf(
    "insert into group_categories (group_id, name, icon, color) values ($1, 'Hogar', 'tag', 'blue') returning id",
    [group],
  );
  return idOf(
    `insert into group_expenses
       (group_id, payer_member_id, created_by_member_id, category_id, currency, amount, description,
        split_mode, occurred_at)
     values ($1, $2, $2, $3, 'ARS', 345678950, 'Heladera', 'equal', now()) returning id`,
    [group, member, category],
  );
}

async function seedInstallment(): Promise<string> {
  const user = await idOf(
    `insert into users (email, password_hash, time_zone, language)
     values ('a@installment.test', 'h', 'UTC', 'es') returning id`,
  );
  const account = (currency: string) =>
    idOf(
      `insert into accounts (owner_id, name, type, currency, opening_balance, include_in_available)
       values ($1, 'Visa ' || $2, 'credit_card', $2, 0, false) returning id`,
      [user, currency],
    );
  const card = await idOf(
    `insert into credit_cards (owner_id, name, closing_day, due_day, ars_account_id, usd_account_id)
     values ($1, 'Visa', 25, 10, $2, $3) returning id`,
    [user, await account('ARS'), await account('USD')],
  );
  const category = await idOf(
    "insert into categories (owner_id, kind, name, icon, color) values ($1, 'expense', 'Hogar', 'tag', 'blue') returning id",
    [user],
  );
  const purchase = await idOf(
    `insert into installment_purchases
       (owner_id, card_id, category_id, total_amount, installment_count, purchased_on)
     values ($1, $2, $3, 20000, 2, '2026-10-01') returning id`,
    [user, card, category],
  );
  await client.query(
    "insert into installments (purchase_id, owner_id, number, period, amount) values ($1, $2, 1, '2026-10', 10000)",
    [purchase, user],
  );
  return purchase;
}

async function rollBack(): Promise<void> {
  await client.query('begin');
  await client.query(await readFile(`${migrationsFolder}/rollback/${TAG}.down.sql`, 'utf8'));
  await client.query('commit');
}

const sqlState = async (query: string, values: unknown[]): Promise<string | undefined> => {
  try {
    await client.query(query, values);
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

describe(`${TAG} migration`, () => {
  it('leaves the existing expenses as they were, up and down, and runs twice', async () => {
    await rollBack();
    expect(await columns()).toEqual([]);
    const first = await seedExpense();
    const second = await seedExpense();
    const before = await expenses();

    await runMigrations(throwawayUrl);
    expect(await columns()).toEqual(['installment_number', 'installment_purchase_id']);
    expect(await expenses()).toEqual(before);

    const purchase = await seedInstallment();
    const link =
      'update group_expenses set installment_purchase_id = $2, installment_number = $3 where id = $1';
    expect(await sqlState(link, [first, purchase, null])).toBe('23514');
    expect(await sqlState(link, [first, purchase, 9])).toBe('23503');
    expect(await sqlState(link, [first, purchase, 1])).toBeUndefined();
    expect(await sqlState(link, [second, purchase, 1])).toBe('23505');

    await rollBack();
    await rollBack();
    expect(await expenses()).toEqual(before);
    await runMigrations(throwawayUrl);
    expect(await columns()).toHaveLength(2);
  });
});
