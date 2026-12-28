import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDefaultAccount } from '../../src/accounts';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { startFakeGoogleOidc, type FakeGoogleOidc } from '../fixtures/fake-google-oidc';
import { createIdentityHarness, type IdentityHarness } from '../helpers/identity-harness';
import { parseSetCookies, seedUser } from '../helpers/session-client';
import { testDatabaseUrl } from '../helpers/test-database';
import { trustedHeaders } from '../helpers/test-env';

let connection: DatabaseConnection;
let google: FakeGoogleOidc;

beforeAll(async () => {
  connection = createDatabase(testDatabaseUrl);
  google = await startFakeGoogleOidc();
});

afterAll(async () => {
  await google.close();
  await connection.pool.end();
});

const BINDING_COOKIE = '__Secure-argent_oauth';
const FIFTEEN_MINUTES = 15 * 60 * 1000;
const unique = (label: string) => `${label}-${Date.now()}-${Math.random()}@gmail.com`;

function harness(): IdentityHarness {
  const created = createIdentityHarness(connection, {
    realSessions: true,
    google,
    env: { TRUST_PROXY: '1' },
    onUserCreated: [seedDefaultAccount],
  });
  const now = created.clock.now().getTime();
  created.clock.advance(FIFTEEN_MINUTES - (now % FIFTEEN_MINUTES));
  return created;
}

function register(app: IdentityHarness, email: string, language: string) {
  return request(app.app)
    .post('/auth/register')
    .set(trustedHeaders)
    .set('X-Forwarded-For', `203.0.113.${Math.floor(Math.random() * 250) + 1}`)
    .send({ email, password: 'a long enough passphrase', displayName: 'Test', language });
}

async function googleSignIn(app: IdentityHarness, email: string, language: string) {
  const started = await request(app.app)
    .get('/auth/google/start')
    .query({ timeZone: 'America/Cordoba', language })
    .set('X-Forwarded-For', '198.51.100.7');
  const binding = parseSetCookies(started).get(BINDING_COOKIE)?.value ?? '';
  const { continueUrl } = await google.consent(started.headers.location as string, {
    sub: email,
    email,
    emailVerified: true,
  });
  const target = new URL(continueUrl);
  return request(app.app)
    .get(`${target.pathname}${target.search}`)
    .set('Cookie', `${BINDING_COOKIE}=${binding}`);
}

async function accountsOf(email: string) {
  const result = await connection.pool.query<Record<string, unknown>>(
    `select a.name, a.type, a.currency, a.opening_balance::text as opening_balance,
            a.include_in_available
       from accounts a join users u on u.id = a.owner_id where u.email = lower($1)`,
    [email],
  );
  return result.rows;
}

const cash = (name: string) => ({
  name,
  type: 'cash',
  currency: 'ARS',
  opening_balance: '0',
  include_in_available: true,
});

describe('default account at account creation (P-07)', () => {
  it.each([
    ['es', 'Efectivo'],
    ['en', 'Cash'],
  ])('gives an email sign-up one peso cash account in %s', async (language, name) => {
    const email = unique(`cash-${language}`);

    await register(harness(), email, language).expect(202);

    expect(await accountsOf(email)).toEqual([cash(name)]);
  });

  it('gives a Google sign-up the account, sends it to the first expense, and only once', async () => {
    const app = harness();
    const email = unique('cash-google');

    const first = await googleSignIn(app, email, 'en');

    expect(first.headers.location).toMatch(/\/en\/movements\/new\?type=expense$/);
    const again = await googleSignIn(app, email, 'en');
    expect(again.headers.location).toMatch(/\/en$/);
    expect(await accountsOf(email)).toEqual([cash('Cash')]);
  });

  it('gives an existing user nothing when they sign in with Google', async () => {
    const app = harness();
    const email = unique('cash-existing');
    await seedUser(connection, { email, password: 'a long enough passphrase' });

    await googleSignIn(app, email, 'es');

    expect(await accountsOf(email)).toEqual([]);
  });

  it('leaves the data of an existing user as it was', async () => {
    const app = harness();
    const email = unique('cash-untouched');
    await register(app, email, 'es').expect(202);
    await connection.pool.query(
      `update accounts set name = 'Billetera', opening_balance = 500
        where owner_id = (select id from users where email = lower($1))`,
      [email],
    );

    await register(app, email, 'en').expect(202);
    await googleSignIn(app, email, 'en');

    expect(await accountsOf(email)).toEqual([{ ...cash('Billetera'), opening_balance: '500' }]);
  });

  it('adds nothing when run again, or for someone who already has an account', async () => {
    const email = unique('cash-twice');
    await register(harness(), email, 'es').expect(202);
    const { rows } = await connection.pool.query<{ id: string }>(
      'select id from users where email = lower($1)',
      [email],
    );
    const id = rows[0]?.id ?? '';

    await seedDefaultAccount(connection.db, id);
    await connection.pool.query(`update accounts set name = 'Billetera' where owner_id = $1`, [id]);
    await seedDefaultAccount(connection.db, id);

    expect(await accountsOf(email)).toEqual([cash('Billetera')]);
  });
});
