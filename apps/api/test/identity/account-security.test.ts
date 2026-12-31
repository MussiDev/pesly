import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import {
  createIdentityHarness,
  logEntries,
  type IdentityHarness,
} from '../helpers/identity-harness';
import {
  ACCESS_COOKIE,
  cookieHeader,
  currentSession,
  parseSetCookies,
  refresh,
  REFRESH_COOKIE,
  seedUser,
  sessionFrom,
  signIn,
  type SessionCookies,
} from '../helpers/session-client';
import { testDatabaseUrl } from '../helpers/test-database';
import { trustedHeaders } from '../helpers/test-env';

let connection: DatabaseConnection;
let harness: IdentityHarness;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});

beforeEach(() => {
  harness = createIdentityHarness(connection, { realSessions: true });
});

afterAll(async () => {
  await connection.pool.end();
});

const EMAIL = 'ana@example.com';
const PASSWORD = 'a long enough passphrase';
const NEW_PASSWORD = 'another long enough passphrase';
const SESSION_ONLY_COOKIE = '__Secure-argent_so';

interface Listed {
  id: string;
  userAgent: string | null;
  signedInAt: string;
  lastUsedAt: string;
  current: boolean;
}

async function signedInWith(userAgent: string, email = EMAIL): Promise<SessionCookies> {
  const response = await signIn(harness.app, email, PASSWORD).set('User-Agent', userAgent);
  expect(response.status).toBe(200);
  return sessionFrom(response);
}

async function listed(cookies: SessionCookies): Promise<Listed[]> {
  const response = await request(harness.app)
    .get('/auth/sessions')
    .set('Cookie', cookieHeader(cookies));
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  return (response.body as { sessions: Listed[] }).sessions;
}

function endSession(cookies: Partial<SessionCookies>, id: string) {
  return request(harness.app)
    .delete(`/auth/sessions/${id}`)
    .set(trustedHeaders)
    .set('Cookie', cookieHeader(cookies));
}

function endOthers(cookies: Partial<SessionCookies>) {
  return request(harness.app)
    .post('/auth/sessions/end-others')
    .set(trustedHeaders)
    .set('Cookie', cookieHeader(cookies))
    .send({});
}

function changePassword(cookies: Partial<SessionCookies>, body: object) {
  return request(harness.app)
    .post('/auth/password/change')
    .set(trustedHeaders)
    .set('Cookie', cookieHeader(cookies))
    .send(body);
}

describe('GET /auth/sessions', () => {
  it('lists each signed-in browser once, the current one first, and keeps it through a refresh', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });
    const laptop = await signedInWith('Laptop');
    await signedInWith('Phone');
    const rotated = sessionFrom(await refresh(harness.app, laptop));

    const sessions = await listed(rotated);

    expect(sessions.map(({ userAgent, current }) => ({ userAgent, current }))).toEqual([
      { userAgent: 'Laptop', current: true },
      { userAgent: 'Phone', current: false },
    ]);
  });

  it('cuts a very long browser name to 300 characters', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });

    const [session] = await listed(await signedInWith('x'.repeat(900)));

    expect(session?.userAgent).toBe('x'.repeat(300));
  });

  it('leaves out sessions that are idle too long or belong to someone else', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });
    await seedUser(connection, { email: 'bea@example.com', password: PASSWORD });
    await signedInWith('Old');
    await signedInWith('Bea', 'bea@example.com');
    harness.clock.advance(31 * 24 * 60 * 60 * 1000);

    const sessions = await listed(await signedInWith('Now'));

    expect(sessions.map((session) => session.userAgent)).toEqual(['Now']);
  });

  it('answers 401 without a session (sad path)', async () => {
    expect((await request(harness.app).get('/auth/sessions')).status).toBe(401);
  });
});

describe('ending sessions', () => {
  it('ends one other browser and keeps the current one', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });
    const laptop = await signedInWith('Laptop');
    const phone = await signedInWith('Phone');
    const target = (await listed(laptop)).find((session) => session.userAgent === 'Phone');

    expect((await endSession(laptop, target?.id ?? '')).status).toBe(204);

    expect((await currentSession(harness.app, phone)).status).toBe(401);
    expect((await refresh(harness.app, phone)).status).toBe(401);
    expect((await currentSession(harness.app, laptop)).status).toBe(200);
    // It is over: ending it again finds nothing.
    expect((await endSession(laptop, target?.id ?? '')).status).toBe(404);
  });

  it("answers 404 for another user's session and leaves it alone (sad path)", async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });
    await seedUser(connection, { email: 'bea@example.com', password: PASSWORD });
    const ana = await signedInWith('Ana');
    const bea = await signedInWith('Bea', 'bea@example.com');
    const [target] = await listed(bea);

    expect((await endSession(ana, target?.id ?? '')).status).toBe(404);
    expect((await currentSession(harness.app, bea)).status).toBe(200);
  });

  it('answers 400 for a malformed id and 401 without a session (sad path)', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });
    const cookies = await signedInWith('Laptop');

    expect((await endSession(cookies, 'nope')).status).toBe(400);
    expect((await endSession({}, '00000000-0000-4000-8000-000000000000')).status).toBe(401);
    expect((await endOthers({})).status).toBe(401);
  });

  it('ends every other browser at once', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });
    const phone = await signedInWith('Phone');
    const tablet = await signedInWith('Tablet');
    const laptop = await signedInWith('Laptop');

    expect((await endOthers(laptop)).status).toBe(204);

    expect((await currentSession(harness.app, phone)).status).toBe(401);
    expect((await currentSession(harness.app, tablet)).status).toBe(401);
    expect((await listed(laptop)).map((session) => session.userAgent)).toEqual(['Laptop']);
  });
});

describe('POST /auth/password/change', () => {
  it('changes the password, ends the other sessions and keeps this browser signed in', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });
    const laptop = await signedInWith('Laptop');
    const phone = await signedInWith('Phone');

    const response = await changePassword(laptop, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(response.status).toBe(204);
    expect((await currentSession(harness.app, sessionFrom(response))).status).toBe(200);
    expect((await currentSession(harness.app, laptop)).status).toBe(401);
    expect((await currentSession(harness.app, phone)).status).toBe(401);
    expect((await signIn(harness.app, EMAIL, PASSWORD)).status).toBe(401);
    expect((await signIn(harness.app, EMAIL, NEW_PASSWORD)).status).toBe(200);
    const log = JSON.stringify(logEntries(harness.lines));
    expect(log).toContain('password changed');
    expect(log).not.toContain(PASSWORD);
    expect(log).not.toContain(NEW_PASSWORD);
  });

  it('refuses a wrong current password and counts it toward the sign-in limit (sad path)', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });
    const cookies = await signedInWith('Laptop');
    const body = { currentPassword: 'not the password', newPassword: NEW_PASSWORD };

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      statuses.push((await changePassword(cookies, body)).status);
    }

    expect(statuses[0]).toBe(401);
    expect(statuses.at(-1)).toBe(429);
    expect((await currentSession(harness.app, cookies)).status).toBe(200);
  });

  it('refuses a short, repeated or missing password and changes nothing (sad path)', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });
    const cookies = await signedInWith('Laptop');

    const short = await changePassword(cookies, {
      currentPassword: PASSWORD,
      newPassword: 'short',
    });
    const same = await changePassword(cookies, {
      currentPassword: PASSWORD,
      newPassword: PASSWORD,
    });
    const missing = await changePassword(cookies, { newPassword: NEW_PASSWORD });

    expect(short.body).toEqual({ code: 'PASSWORD_TOO_SHORT' });
    expect(same.status).toBe(400);
    expect(missing.status).toBe(400);
    expect((await signIn(harness.app, EMAIL, PASSWORD)).status).toBe(200);
  });

  it('refuses a breached password (sad path)', async () => {
    harness = createIdentityHarness(connection, {
      realSessions: true,
      breachedPasswordChecker: { isBreached: () => Promise.resolve(true) },
    });
    await seedUser(connection, { email: EMAIL, password: PASSWORD });

    const response = await changePassword(await signedInWith('Laptop'), {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(response.body).toEqual({ code: 'PASSWORD_BREACHED' });
  });

  it('answers 409 for an account that never had a password, and 401 without a session (sad path)', async () => {
    const userId = await seedUser(connection, { email: EMAIL, password: PASSWORD });
    const cookies = await signedInWith('Laptop');
    await connection.pool.query('update users set password_hash = null where id = $1', [userId]);
    const body = { currentPassword: PASSWORD, newPassword: NEW_PASSWORD };

    const response = await changePassword(cookies, body);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ code: 'PASSWORD_NOT_SET' });
    expect((await changePassword({}, body)).status).toBe(401);
  });
});

describe('remember me', () => {
  function signInRemembering(remember: boolean, cookie = '') {
    return request(harness.app)
      .post('/auth/sign-in')
      .set(trustedHeaders)
      .set('Cookie', cookie)
      .send({ email: EMAIL, password: PASSWORD, remember });
  }

  it('sends cookies that end with the browser when the user is not to be remembered, also after a refresh', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });

    const response = await signInRemembering(false);

    const cookies = parseSetCookies(response);
    for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, SESSION_ONLY_COOKIE]) {
      expect(cookies.get(name)?.attributes).not.toHaveProperty('max-age');
      expect(cookies.get(name)?.attributes).not.toHaveProperty('expires');
    }
    const renewed = await request(harness.app)
      .post('/auth/refresh')
      .set(trustedHeaders)
      .set('Cookie', `${cookieHeader(sessionFrom(response))}; ${SESSION_ONLY_COOKIE}=1`)
      .send();
    expect(parseSetCookies(renewed).get(REFRESH_COOKIE)?.attributes).not.toHaveProperty('max-age');
  });

  it('keeps the session when remembered and drops an earlier flag', async () => {
    await seedUser(connection, { email: EMAIL, password: PASSWORD });

    const cookies = parseSetCookies(await signInRemembering(true, `${SESSION_ONLY_COOKIE}=1`));

    expect(cookies.get(REFRESH_COOKIE)?.attributes).toHaveProperty('max-age');
    expect(cookies.get(SESSION_ONLY_COOKIE)?.value).toBe('');
  });
});
