import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { migrationsFolder, runMigrations } from '../../src/shared/db/migrate';
import { ensureTestDatabase, testDatabaseUrl } from '../helpers/test-database';

const TAG = '0046_settlement_receiver_account';
const HOOK_TIMEOUT_MS = 30_000;

const throwawayUrl = (() => {
  const url = new URL(testDatabaseUrl);
  const testName = url.pathname.replace(/^\//, '').replace(/_test$/, '');
  url.pathname = `/${testName}_receiver_account_migration_test`;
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

const idOf = async (query: string, values: unknown[]): Promise<string> =>
  (await client.query<{ id: string }>(query, values)).rows[0]?.id ?? '';

const payments = async () =>
  (
    await client.query<Record<string, unknown>>(
      `select to_jsonb(t) - 'receiver_account_id' as payment from group_settlements t order by id`,
    )
  ).rows;

async function hasColumn(): Promise<boolean> {
  const result = await client.query(
    `select 1 from information_schema.columns
      where table_name = 'group_settlements' and column_name = 'receiver_account_id'`,
  );
  return result.rowCount === 1;
}

/** A payment as the previous release stores it, with the account of whoever recorded it. */
async function seedPayment(userId: string, accountId: string): Promise<void> {
  const group = await idOf(
    "insert into groups (name, default_rate_type) values ('Viaje', 'blue') returning id",
    [],
  );
  const payer = await idOf(
    "insert into group_members (group_id, display_name) values ($1, 'Pedro') returning id",
    [group],
  );
  const receiver = await idOf(
    'insert into group_members (group_id, user_id) values ($1, $2) returning id',
    [group, userId],
  );
  await client.query(
    `insert into group_settlements
       (id, group_id, from_member_id, to_member_id, currency, amount, occurred_at,
        created_by_member_id, account_id, account_member_id)
     values (gen_random_uuid(), $1, $2, $3, 'ARS', 345678950, now(), $3, $4, $3)`,
    [group, payer, receiver, accountId],
  );
}

async function rollBack(): Promise<void> {
  await client.query('begin');
  // The newest first: the migrator replays only what is newer.
  for (const tag of ['0047_group_expense_installment', TAG]) {
    await client.query(await readFile(`${migrationsFolder}/rollback/${tag}.down.sql`, 'utf8'));
  }
  await client.query('commit');
}

describe(`${TAG} migration`, () => {
  it('leaves the existing payments as they were, up and down, and runs twice', async () => {
    await rollBack();
    expect(await hasColumn()).toBe(false);

    const user = await idOf(
      `insert into users (email, password_hash, time_zone, language)
       values ('a@receiver.test', 'h', 'UTC', 'es') returning id`,
      [],
    );
    const account = await idOf(
      `insert into accounts (owner_id, name, type, currency, opening_balance, include_in_available)
       values ($1, 'Caja', 'cash', 'ARS', 0, true) returning id`,
      [user],
    );
    await seedPayment(user, account);
    const before = await payments();
    expect(before).toHaveLength(1);

    await runMigrations(throwawayUrl);
    expect(await hasColumn()).toBe(true);
    expect(await payments()).toEqual(before);
    const chosen = await client.query(
      'select 1 from group_settlements where receiver_account_id is not null',
    );
    expect(chosen.rowCount).toBe(0);

    await rollBack();
    await rollBack();
    expect(await payments()).toEqual(before);
    await runMigrations(throwawayUrl);
    expect(await hasColumn()).toBe(true);
  });
});
