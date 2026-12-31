// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ChangePasswordContainer } from '../src/features/security/containers/change-password-container';
import { DeviceSessionsContainer } from '../src/features/security/containers/device-sessions-container';
import { SecurityContainer } from '../src/features/security/containers/security-container';
import { describeUserAgent } from '../src/lib/describe-user-agent';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es } = CATALOGS;
const t = es.security.password;
const tSessions = es.security.sessions;

const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const HERE = '11111111-1111-4111-8111-111111111111';
const THERE = '22222222-2222-4222-8222-222222222222';

const session = (id: string, userAgent: string | null, current: boolean) => ({
  id,
  userAgent,
  current,
  signedInAt: '2026-12-01T15:00:00.000Z',
  lastUsedAt: '2026-12-19T15:00:00.000Z',
});
const BOTH = {
  status: 200,
  body: { sessions: [session(HERE, WINDOWS, true), session(THERE, IPHONE, false)] },
};
const ONE = { status: 200, body: { sessions: [session(HERE, WINDOWS, true)] } };
const DONE = { status: 204 };

function profile(deletionReauth: 'password' | 'google' = 'password') {
  return {
    status: 200,
    body: {
      displayName: 'Ana',
      email: 'ana@example.com',
      twoFactorEnabled: false,
      deletionReauth,
      preferences: {
        defaultRateType: 'blue',
        displayCurrency: 'ARS',
        timeZone: 'America/Argentina/Buenos_Aires',
        language: 'es',
      },
    },
  };
}

async function fill(current: string, next: string, again = next) {
  const user = userEvent.setup();
  const type = async (label: string, text: string) => {
    if (text !== '') await user.type(screen.getByLabelText(label), text);
  };
  await type(t.current, current);
  await type(t.new, next);
  await type(t.confirm, again);
  await user.click(screen.getByRole('button', { name: t.submit }));
}

describe('ChangePasswordContainer', () => {
  it('sends both passwords, never the repeated one, and empties the form', async () => {
    const { calls } = stubApi({
      'GET /profile': profile(),
      'POST /auth/password/change': DONE,
    });
    renderApp(<ChangePasswordContainer />);

    await fill('the old passphrase', 'the new passphrase');

    expect(await screen.findByText(t.done)).toBeDefined();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      currentPassword: 'the old passphrase',
      newPassword: 'the new passphrase',
    });
    expect(screen.getByLabelText<HTMLInputElement>(t.current).value).toBe('');
  });

  it.each([
    ['', 'the new passphrase', undefined, es.errors.passwordRequired],
    ['the old passphrase', 'short', undefined, es.errors.passwordTooShort],
    ['the old passphrase', 'the old passphrase', undefined, es.errors.passwordSame],
    ['the old passphrase', 'the new passphrase', 'another thing', es.errors.passwordMismatch],
    ['the old passphrase', 'x'.repeat(129), undefined, es.errors.passwordTooLong],
  ])('refuses %j, %j, %j without asking the API (sad path)', async (current, next, again, text) => {
    const { calls } = stubApi({ 'GET /profile': profile() });
    renderApp(<ChangePasswordContainer />);

    await fill(current, next, again);

    expect(await screen.findByText(text)).toBeDefined();
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
  });

  it.each([
    [401, 'INVALID_CREDENTIALS', es.errors.currentPasswordWrong],
    [400, 'PASSWORD_BREACHED', es.errors.passwordBreached],
    [429, 'RATE_LIMITED', es.errors.retryLater],
  ])('shows what the API answered: %i %s (sad path)', async (status, code, text) => {
    stubApi({
      'GET /profile': profile(),
      'POST /auth/password/change': { status, body: { code } },
    });
    renderApp(<ChangePasswordContainer />);

    await fill('the old passphrase', 'the new passphrase');

    expect(await screen.findByText(text)).toBeDefined();
  });

  it('marks each requirement as it is met', async () => {
    stubApi({ 'GET /profile': profile() });
    renderApp(<ChangePasswordContainer />);
    const met = () =>
      within(screen.getByRole('list', { name: t.checks }))
        .getAllByRole('listitem')
        .map((item) => item.textContent.endsWith(t.met));

    expect(met()).toEqual([false, false, false]);
    await userEvent.type(screen.getByLabelText(t.new), 'the new passphrase');
    expect(met()).toEqual([true, true, false]);
    await userEvent.type(screen.getByLabelText(t.confirm), 'the new passphrase');
    expect(met()).toEqual([true, true, true]);
  });

  it('offers the emailed link to an account that only uses Google', async () => {
    stubApi({ 'GET /profile': profile('google') });
    renderApp(<ChangePasswordContainer />);

    const link = await screen.findByRole('link', { name: t.create });
    expect(link.getAttribute('href')).toBe('/es/forgot-password');
    expect(screen.queryByLabelText(t.current)).toBeNull();
  });
});

describe('DeviceSessionsContainer', () => {
  it('names each browser, marks this one and closes another', async () => {
    const { calls } = stubApi({
      'GET /auth/sessions': [BOTH, ONE],
      [`DELETE /auth/sessions/${THERE}`]: DONE,
    });
    renderApp(<DeviceSessionsContainer />);

    const list = await screen.findByRole('list', { name: tSessions.title });
    const [here, there] = within(list).getAllByRole('listitem');
    expect(here?.textContent).toContain('Chrome en Windows');
    expect(here?.textContent).toContain(tSessions.current);
    expect(there?.textContent).toContain('Safari en iPhone');

    await userEvent.click(
      screen.getByRole('button', { name: 'Cerrar la sesión de Safari en iPhone' }),
    );

    expect(await screen.findByText(tSessions.ended)).toBeDefined();
    await waitFor(() => {
      expect(screen.queryByText('Safari en iPhone')).toBeNull();
    });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET /auth/sessions',
      `DELETE /auth/sessions/${THERE}`,
      'GET /auth/sessions',
    ]);
    // Nothing else to close.
    expect(screen.queryByRole('button', { name: tSessions.endOthers })).toBeNull();
  });

  it('closes every other session', async () => {
    stubApi({ 'GET /auth/sessions': [BOTH, ONE], 'POST /auth/sessions/end-others': DONE });
    renderApp(<DeviceSessionsContainer />);

    await userEvent.click(await screen.findByRole('button', { name: tSessions.endOthers }));

    expect(await screen.findByText(tSessions.othersEnded)).toBeDefined();
  });

  it('says when a session could not be closed, and when the list cannot be read (sad path)', async () => {
    stubApi({
      'GET /auth/sessions': [{ status: 500, body: { code: 'INTERNAL' } }, BOTH],
      'POST /auth/sessions/end-others': { status: 500, body: { code: 'INTERNAL' } },
    });
    renderApp(<DeviceSessionsContainer />);

    await userEvent.click(await screen.findByRole('button', { name: es.app.retry }));
    await userEvent.click(await screen.findByRole('button', { name: tSessions.endOthers }));

    expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
  });
});

describe('SecurityContainer', () => {
  it('reads the sessions again after a password change, which ends the others', async () => {
    stubApi({
      'GET /profile': profile(),
      'GET /auth/2fa': { status: 200, body: { enabled: false, recoveryCodesRemaining: 0 } },
      'GET /auth/sessions': [BOTH, ONE],
      'POST /auth/password/change': DONE,
    });
    renderApp(<SecurityContainer />);
    await screen.findByText('Safari en iPhone');

    await fill('the old passphrase', 'the new passphrase');

    await waitFor(() => {
      expect(screen.queryByText('Safari en iPhone')).toBeNull();
    });
    expect(screen.getByText(t.done)).toBeDefined();
  });
});

describe('describeUserAgent', () => {
  it.each([
    [WINDOWS, 'Chrome', 'Windows', false],
    [`${WINDOWS} Edg/140.0`, 'Edge', 'Windows', false],
    [IPHONE, 'Safari', 'iPhone', true],
    [
      'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0',
      'Firefox',
      'Android',
      true,
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
      'Firefox',
      'Linux',
      false,
    ],
  ])('reads %s', (userAgent, browser, system, mobile) => {
    expect(describeUserAgent(userAgent)).toEqual({ browser, system, mobile });
  });

  it('says nothing about what it does not know (sad path)', () => {
    expect(describeUserAgent(null)).toBeNull();
    expect(describeUserAgent('curl/8.0')).toBeNull();
  });
});
