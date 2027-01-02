import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrationsFolder, runMigrations } from '../../src/shared/db/migrate';
import { ensureTestDatabase, testDatabaseUrl } from '../helpers/test-database';

const throwaway = new URL(testDatabaseUrl);
throwaway.pathname = `${throwaway.pathname}_card_links_test`;
const throwawayUrl = throwaway.toString();
const HOOK_TIMEOUT_MS = 30_000;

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

const insert = async (sql: string, values: unknown[]): Promise<string> =>
  (await client.query<{ id: string }>(`${sql} returning id`, values)).rows[0]?.id ?? '';

const account = (owner: string, currency: string) =>
  insert(
    `insert into accounts (owner_id, name, type, currency, opening_balance, include_in_available)
     values ($1, $2, 'cash', $3, 0, true)`,
    [owner, `Caja ${randomUUID()}`, currency],
  );

describe('0043_movement_card_statements migration', () => {
  it('links the automatic debits already recorded, and its rollback runs twice and loses no movement', async () => {
    const owner = await insert(
      `insert into users (email, password_hash, time_zone, language) values ($1, 'h', 'UTC', 'es')`,
      [`${randomUUID()}@links.test`],
    );
    const bank = await account(owner, 'ARS');
    const ars = await account(owner, 'ARS');
    const card = await insert(
      `insert into credit_cards (owner_id, name, closing_day, due_day, ars_account_id, usd_account_id)
       values ($1, 'Visa', 24, 5, $2, $3)`,
      [owner, ars, await account(owner, 'USD')],
    );
    const debit = await insert(
      `insert into movements (owner_id, type, account_id, destination_account_id, amount, destination_amount, occurred_at)
       values ($1, 'transfer', $2, $3, 500, 500, now())`,
      [owner, bank, ars],
    );
    await client.query(
      `insert into card_automatic_debits (card_id, owner_id, period, currency, status, movement_id)
       values ($1, $2, '2026-09', 'ARS', 'recorded', $3)`,
      [card, owner, debit],
    );
    // The newest has the greater journal `when`, so it goes first: the migrator replays only what is newer.
    await client.query(
      await readFile(
        `${migrationsFolder}/rollback/0047_group_expense_installment.down.sql`,
        'utf8',
      ),
    );
    await client.query(
      await readFile(
        `${migrationsFolder}/rollback/0046_settlement_receiver_account.down.sql`,
        'utf8',
      ),
    );
    await client.query(
      await readFile(`${migrationsFolder}/rollback/0045_holding_price_history.down.sql`, 'utf8'),
    );
    await client.query(
      await readFile(`${migrationsFolder}/rollback/0044_fynix_details.down.sql`, 'utf8'),
    );
    const down = await readFile(
      `${migrationsFolder}/rollback/0043_movement_card_statements.down.sql`,
      'utf8',
    );

    await client.query(down);
    await client.query(down);
    const gone = await client.query<{ t: string | null }>(
      `select to_regclass('public.movement_card_statements') as t`,
    );
    expect(gone.rows[0]?.t).toBeNull();
    await runMigrations(throwawayUrl);

    const links = await client.query('select * from movement_card_statements');
    expect(links.rows).toEqual([
      { movement_id: debit, owner_id: owner, card_id: card, period: '2026-09', kind: 'payment' },
    ]);
    await expect(
      client.query(`update movement_card_statements set period = '2026-13'`),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
