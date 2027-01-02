import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrationsFolder, runMigrations } from '../../src/shared/db/migrate';
import { ensureTestDatabase, testDatabaseUrl } from '../helpers/test-database';

/** A throwaway database next to the test database, so the chain can be rolled back freely. */
const throwawayUrl = (() => {
  const url = new URL(testDatabaseUrl);
  url.pathname = `${url.pathname.replace(/_test$/, '')}_fynix_details_migration_test`;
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
}, 30_000);

afterAll(async () => {
  await emptyTheDatabase();
  await client.end();
});

async function sqlState(statement: string, values: unknown[] = []): Promise<string | undefined> {
  try {
    await client.query(statement, values);
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

const insertUser = (email: string) =>
  client
    .query<{ id: string }>(
      "insert into users (email, time_zone, language) values ($1, 'UTC', 'es') returning id",
      [email],
    )
    .then((result) => result.rows[0]?.id ?? '');

const CHECK_VIOLATION = '23514';

describe('0044_fynix_details migration', () => {
  it('takes the new optional details and refuses the malformed ones', async () => {
    const user = await insertUser('details@example.test');
    const set = (column: string, value: string) =>
      sqlState(`update users set ${column} = $2 where id = $1`, [user, value]);
    expect(await set('phone', '+5491112345678')).toBeUndefined();
    expect(await set('country', 'AR')).toBeUndefined();
    expect(await set('phone', '11 1234')).toBe(CHECK_VIOLATION);
    expect(await set('country', 'Argentina')).toBe(CHECK_VIOLATION);

    const plan = (amount: string, day: string) =>
      sqlState(
        `insert into goals (owner_id, name, target_amount, currency, planned_amount, planned_day)
         values ($1, 'Viaje', 1000, 'ARS', ${amount}, ${day})`,
        [user],
      );
    expect(await plan('100', '5')).toBeUndefined();
    expect(await plan('null', 'null')).toBeUndefined();
    expect(await plan('100', 'null')).toBe(CHECK_VIOLATION);
    expect(await plan('0', '5')).toBe(CHECK_VIOLATION);
    expect(await plan('100', '32')).toBe(CHECK_VIOLATION);

    const hours = (from: string, to: string) =>
      sqlState(
        `insert into notification_preferences (user_id, active_from, active_to)
         values ($1, ${from}, ${to})
         on conflict (user_id) do update set active_from = excluded.active_from, active_to = excluded.active_to`,
        [user],
      );
    expect(await hours('480', '1320')).toBeUndefined();
    expect(await hours('480', 'null')).toBe(CHECK_VIOLATION);
    expect(await hours('480', '480')).toBe(CHECK_VIOLATION);

    const exported = (from: string, format: string) =>
      sqlState(
        `insert into data_exports (owner_id, from_date, to_date, sections, format)
         values ($1, $2, '2026-12-31', '{movements}', $3)`,
        [user, from, format],
      );
    expect(await exported('2026-01-01', 'csv')).toBeUndefined();
    expect(await exported('2027-01-01', 'csv')).toBe(CHECK_VIOLATION);
    expect(await exported('2026-01-01', 'pdf')).toBe(CHECK_VIOLATION);
  });

  it('is reverted by its rollback, which runs twice, keeping the users and the goals', async () => {
    const down = await readFile(`${migrationsFolder}/rollback/0044_fynix_details.down.sql`, 'utf8');
    const count = async (table: string) =>
      (await client.query(`select 1 from ${table}`)).rowCount ?? 0;
    const [users, goals] = [await count('users'), await count('goals')];
    expect(goals).toBeGreaterThan(0);
    // The greater journal `when` goes first: the migrator replays only what is newer.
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
    await client.query(down);
    await client.query(down);
    expect(await sqlState('select 1 from data_exports')).toBe('42P01');
    expect(await sqlState('select phone from users')).toBe('42703');
    expect([await count('users'), await count('goals')]).toEqual([users, goals]);

    await runMigrations(throwawayUrl);
    expect(await sqlState('select phone, country from users')).toBeUndefined();
    expect(await count('users')).toBe(users);
  });
});
