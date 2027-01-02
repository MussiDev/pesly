import { readFile } from 'node:fs/promises';
import { addDays, type InvestmentsReturnResponse } from '@pesly/shared';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createInvestmentsRoutes } from '../../src/investments';
import { TakeDailySnapshots } from '../../src/investments/application/take-daily-snapshots';
import { DrizzleSnapshotRepository } from '../../src/investments/infrastructure/db/drizzle-snapshot-repository';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { migrationsFolder, runMigrations } from '../../src/shared/db/migrate';
import { createLogger } from '../../src/shared/logging/logger';
import { MutableClock } from '../fakes/mutable-clock';
import { createIdentityHarness } from '../helpers/identity-harness';
import { cookieHeader, seedUser, sessionFrom, signIn } from '../helpers/session-client';
import { ensureTestDatabase, testDatabaseUrl } from '../helpers/test-database';
import { insertHolding, insertPortfolio, sqlState } from './fakes/price-db';

const UNIT = 100_000_000n;
const CREATED = new Date('2026-01-01T00:00:00.000Z');
const PASSWORD = 'a long enough passphrase';
const BUENOS_AIRES = 'America/Argentina/Buenos_Aires';

let connection: DatabaseConnection;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});

afterAll(async () => {
  await connection.pool.end();
});

const user = (email: string, timeZone = 'UTC') =>
  seedUser(connection, { email, password: PASSWORD, timeZone });

async function heldHolding(ownerId: string, portfolioId: string, ticker: string, currency = 'ARS') {
  const id = await insertHolding(connection.pool, {
    portfolioId,
    ownerId,
    ticker,
    type: 'cedear',
    currency,
    quantity: 10n * UNIT,
  });
  await connection.pool.query('update holdings set created_at = $2 where id = $1', [id, CREATED]);
  return id;
}

const setPrice = (id: string, unitPrice: bigint, pricedAt: Date) =>
  connection.pool.query(
    "update holdings set unit_price = $2, price_source = 'manual', priced_at = $3 where id = $1",
    [id, unitPrice.toString(), pricedAt],
  );

const storedDays = async (ownerId: string) =>
  (
    await connection.pool.query<{ day: string; quantity: string; unit_price: string | null }>(
      `select to_char(snapshot_date, 'YYYY-MM-DD') as day, quantity, unit_price
       from holding_price_snapshots where owner_id = $1 order by snapshot_date, unit_price`,
      [ownerId],
    )
  ).rows;

describe('DrizzleSnapshotRepository.saveHoldings', () => {
  const save = (zone: string, date: string) =>
    new DrizzleSnapshotRepository(connection.db).saveHoldings(zone, date, new Date());

  it('stores every holding of the zone, priced or not, once per day', async () => {
    const ana = await user('ana@history.test');
    const bob = await user('bob@history.test', BUENOS_AIRES);
    const portfolio = await insertPortfolio(connection.pool, ana);
    const priced = await heldHolding(ana, portfolio, 'AAPL');
    await heldHolding(ana, portfolio, 'MSFT');
    await heldHolding(bob, await insertPortfolio(connection.pool, bob), 'KO');
    await setPrice(priced, 100_00n, CREATED);

    await save('UTC', '2026-10-01');
    // A later pass of the same day changes nothing, whatever happened since.
    await setPrice(priced, 999_00n, CREATED);
    await heldHolding(ana, portfolio, 'LATE');
    await save('UTC', '2026-10-01');

    expect(await storedDays(ana)).toEqual([
      { day: '2026-10-01', quantity: '1000000000', unit_price: '10000' },
      { day: '2026-10-01', quantity: '1000000000', unit_price: null },
    ]);
    expect(await storedDays(bob)).toEqual([]);
  });

  it('leaves out a holding created after that local day', async () => {
    const ana = await user('ana@history.test', BUENOS_AIRES);
    const holding = await heldHolding(ana, await insertPortfolio(connection.pool, ana), 'AAPL');
    // 01:00 UTC on the 2nd is still the 1st in Buenos Aires.
    await connection.pool.query('update holdings set created_at = $2 where id = $1', [
      holding,
      '2026-10-02T01:00:00.000Z',
    ]);
    await save(BUENOS_AIRES, '2026-09-30');
    expect(await storedDays(ana)).toEqual([]);
    await save(BUENOS_AIRES, '2026-10-01');
    expect(await storedDays(ana)).toHaveLength(1);
  });

  it('keeps the past of a removed holding and drops it with its portfolio', async () => {
    const ana = await user('ana@history.test');
    const portfolio = await insertPortfolio(connection.pool, ana);
    const holding = await heldHolding(ana, portfolio, 'AAPL');
    await save('UTC', '2026-10-01');

    await connection.pool.query('delete from holdings where id = $1', [holding]);
    expect(await storedDays(ana)).toHaveLength(1);
    await connection.pool.query('delete from portfolios where id = $1', [portfolio]);
    expect(await storedDays(ana)).toHaveLength(0);
  });

  it('refuses half a price, no quantity and the portfolio of another user', async () => {
    const ana = await user('ana@history.test');
    const bob = await user('bob@history.test');
    const portfolio = await insertPortfolio(connection.pool, ana);
    const insert = (owner: string, quantity: string, price: string | null, pricedAt: Date | null) =>
      sqlState(
        connection.pool,
        `insert into holding_price_snapshots
           (holding_id, portfolio_id, owner_id, snapshot_date, currency, quantity, unit_price, priced_at, taken_at)
         values (gen_random_uuid(), $1, $2, '2026-10-01', 'ARS', $3, $4, $5, now())`,
        [portfolio, owner, quantity, price, pricedAt],
      );
    expect(await insert(ana, '1', '100', CREATED)).toBeUndefined();
    expect(await insert(ana, '1', null, null)).toBeUndefined();
    expect(await insert(ana, '1', '100', null)).toBe('23514');
    expect(await insert(ana, '1', null, CREATED)).toBe('23514');
    expect(await insert(ana, '0', null, null)).toBe('23514');
    expect(await insert(bob, '1', null, null)).toBe('23503');
  });
});

describe('GET /investments/return', () => {
  const clock = new MutableClock();

  function appWith(): Express {
    const logger = createLogger({ level: 'silent' });
    return createIdentityHarness(connection, {
      realSessions: true,
      routerFactories: [createInvestmentsRoutes({ db: connection.db, clock, logger })],
    }).app;
  }

  const read = async (app: Express, email: string) =>
    request(app)
      .get('/investments/return')
      .set('Cookie', cookieHeader(sessionFrom(await signIn(app, email, PASSWORD))));

  it('answers 401 without a session', async () => {
    expect((await request(appWith()).get('/investments/return')).status).toBe(401);
  });

  it('goes from "not enough history" to a figure as the daily job stores 30 days', async () => {
    const app = appWith();
    const ana = await user('ana@return.test');
    await user('bob@return.test');
    const portfolio = await insertPortfolio(connection.pool, ana, { createdAt: CREATED });
    const pesos = await heldHolding(ana, portfolio, 'AAPL');
    const dollars = await heldHolding(ana, portfolio, 'KO', 'USD');
    const job = new TakeDailySnapshots({
      snapshots: new DrizzleSnapshotRepository(connection.db),
    });
    const today = clock.now().toISOString().slice(0, 10);
    const noon = (day: string) => new Date(`${day}T12:00:00.000Z`);

    const empty = (await read(app, 'ana@return.test')).body as InvestmentsReturnResponse;
    expect(empty).toEqual({
      windowDays: 30,
      period: null,
      currencies: ['ARS', 'USD'].map((currency) => ({
        currency,
        recordedDays: 0,
        status: 'insufficient_history',
      })),
    });

    // Each pass stores the day before it: 31 passes store the 31 ends of day of a 30-day period.
    for (let ago = 30; ago >= 0; ago -= 1) {
      const day = addDays(today, -ago);
      await setPrice(pesos, ago > 10 ? 100_00n : 110_00n, noon(addDays(day, -1)));
      await setPrice(dollars, 50_00n, noon(addDays(day, -1)));
      if (ago === 15) {
        await connection.pool.query('update holdings set quantity = $2 where id = $1', [
          pesos,
          (20n * UNIT).toString(),
        ]);
      }
      await job.execute(noon(day));
      if (ago === 1) {
        expect((await read(app, 'ana@return.test')).body).toMatchObject({
          currencies: [
            { currency: 'ARS', recordedDays: 29, status: 'insufficient_history' },
            { currency: 'USD', recordedDays: 29, status: 'insufficient_history' },
          ],
        });
      }
    }

    const response = await read(app, 'ana@return.test');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      windowDays: 30,
      period: { from: addDays(today, -31), to: addDays(today, -1) },
      currencies: [
        {
          currency: 'ARS',
          recordedDays: 30,
          status: 'available',
          basisPoints: '1000',
          startValue: '100000',
          endValue: '220000',
          priceChange: '20000',
          contributions: '100000',
          withdrawals: '0',
        },
        {
          currency: 'USD',
          recordedDays: 30,
          status: 'available',
          basisPoints: '0',
          startValue: '50000',
          endValue: '50000',
          priceChange: '0',
          contributions: '0',
          withdrawals: '0',
        },
      ],
    });

    // Another user sees nothing of it.
    expect((await read(app, 'bob@return.test')).body).toEqual({
      windowDays: 30,
      period: null,
      currencies: [],
    });
  });
});

describe('0045_holding_price_history migration', () => {
  const throwawayUrl = (() => {
    const url = new URL(testDatabaseUrl);
    url.pathname = `${url.pathname.replace(/_test$/, '')}_price_history_migration_test`;
    return url.toString();
  })();

  it('is reverted by its rollback, which runs twice, keeping holdings and portfolio values', async () => {
    await ensureTestDatabase(throwawayUrl);
    const client = new pg.Client({ connectionString: throwawayUrl });
    await client.connect();
    const empty = async () => {
      await client.query('drop schema if exists drizzle cascade');
      await client.query('drop schema if exists public cascade');
      await client.query('create schema public');
    };
    try {
      await empty();
      await runMigrations(throwawayUrl);
      const kept = async () =>
        (
          await client.query(
            `select (select row_to_json(h) from holdings h) as holding,
                    (select row_to_json(v) from portfolio_value_snapshots v) as total`,
          )
        ).rows as unknown[];
      await client.query(`
        with u as (insert into users (email, time_zone, language) values ('a@b.test', 'UTC', 'es') returning id),
             p as (insert into portfolios (owner_id, name) select id, 'Balanz' from u returning id, owner_id),
             v as (insert into portfolio_value_snapshots (portfolio_id, owner_id, snapshot_date, currency, total_value, taken_at)
                   select id, owner_id, '2026-10-01', 'ARS', 1000, now() from p)
        insert into holdings (portfolio_id, owner_id, ticker, instrument_name, instrument_type, quantity, valuation_currency)
        select id, owner_id, 'AAPL', 'Apple', 'cedear', 100000000, 'ARS' from p`);
      await client.query(`
        insert into holding_price_snapshots (holding_id, portfolio_id, owner_id, snapshot_date, currency, quantity, taken_at)
        select id, portfolio_id, owner_id, '2026-10-01', valuation_currency, quantity, now() from holdings`);
      const before = await kept();

      // The greater journal `when` goes first.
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
      const down = await readFile(
        `${migrationsFolder}/rollback/0045_holding_price_history.down.sql`,
        'utf8',
      );
      await client.query(down);
      await client.query(down);
      const exists = async () =>
        (await client.query("select to_regclass('public.holding_price_snapshots') as t"))
          .rows[0] as {
          t: string | null;
        };
      expect((await exists()).t).toBeNull();
      expect(await kept()).toEqual(before);

      await runMigrations(throwawayUrl);
      expect((await exists()).t).toBe('holding_price_snapshots');
      expect(await kept()).toEqual(before);
    } finally {
      await empty();
      await client.end();
    }
  }, 30_000);
});
