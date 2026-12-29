// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { runInThisContext } from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VerifyEmailStatus } from '../src/features/auth/components/verify-email-notice';
import { GoogleSignInButton } from '../src/features/auth/components/google-sign-in-button';
import { EntryGate, HomeEntry } from '../src/features/landing/containers/entry-gate';
import { ENTRY_SCRIPT, expectSession, readEntryHint } from '../src/lib/entry-hint';
import { SESSION_POINTER_KEY, writeSessionPointer } from '../src/lib/local-store/session-pointer';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const ANONYMOUS = { status: 401, body: { code: 'UNAUTHENTICATED' } };
const SIGNED_IN = {
  status: 200,
  body: {
    user: {
      id: 'u1',
      email: 'ana@example.com',
      emailVerified: true,
      language: 'es',
      timeZone: 'America/Argentina/Buenos_Aires',
    },
  },
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
  delete document.documentElement.dataset.entry;
});

function entry(pathname: string) {
  return (
    <PathnameContext.Provider value={pathname}>
      <EntryGate>
        <HomeEntry landing={<p>public landing</p>}>
          <p>private home</p>
        </HomeEntry>
      </EntryGate>
    </PathnameContext.Provider>
  );
}

describe('entry gate at the site root', () => {
  it('shows the landing to a visitor without a session and never redirects', async () => {
    const { calls } = stubApi({ 'GET /auth/session': ANONYMOUS, 'POST /auth/refresh': ANONYMOUS });

    const { router } = renderApp(entry('/es'));

    expect(screen.getByText('public landing')).toBeTruthy();
    await waitFor(() => {
      expect(calls.length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('private home')).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('keeps the landing when the API cannot be reached', async () => {
    const { calls } = stubApi({ 'GET /auth/session': 'network-error' });

    renderApp(entry('/es'));

    await waitFor(() => {
      expect(calls.length).toBeGreaterThan(0);
    });
    expect(screen.getByText('public landing')).toBeTruthy();
  });

  it('opens the app when this device remembers a session', async () => {
    writeSessionPointer({ userId: 'u1', emailVerified: true });
    stubApi({ 'GET /auth/session': SIGNED_IN });

    renderApp(entry('/es'));

    expect(await screen.findByText('private home')).toBeTruthy();
    expect(screen.queryByText('public landing')).toBeNull();
  });

  it('opens the app when the API has a session this device did not know about', async () => {
    stubApi({ 'GET /auth/session': SIGNED_IN });

    renderApp(entry('/es'));

    expect(await screen.findByText('private home')).toBeTruthy();
  });

  it('never shows the landing on another route: the shell sends the visitor to sign-in', async () => {
    stubApi({ 'GET /auth/session': ANONYMOUS, 'POST /auth/refresh': ANONYMOUS });

    const { router } = renderApp(entry('/es/money'));

    expect(screen.queryByText('public landing')).toBeNull();
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });
});

describe('entry hint', () => {
  it('is false for a new browser visitor', () => {
    expect(readEntryHint()).toBe(false);
  });

  it('is true once a sign-in was just made in this tab', () => {
    expectSession();
    expect(readEntryHint()).toBe(true);
  });

  it('is set on leaving for Google, which comes back to the root with cookies only', () => {
    renderApp(<GoogleSignInButton href="#google" />);

    fireEvent.click(screen.getByRole('link'));

    expect(readEntryHint()).toBe(true);
  });

  it('is set on continuing from a verified email, so the root sends to sign-in or the app', () => {
    renderApp(
      <VerifyEmailStatus
        status="verified"
        resendStatus="idle"
        errors={{}}
        onResend={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole('link', { name: CATALOGS.es.auth.verifyEmail.continue }));

    expect(readEntryHint()).toBe(true);
  });

  it('is true for the installed app, by display mode or by its start address', () => {
    window.history.replaceState(null, '', '/es?source=pwa');
    expect(readEntryHint()).toBe(true);

    window.history.replaceState(null, '', '/es');
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('standalone') }));
    expect(readEntryHint()).toBe(true);
  });

  it.each([
    ['nothing', () => null, undefined],
    [
      'a stored session',
      () => {
        localStorage.setItem(SESSION_POINTER_KEY, '{}');
      },
      'app',
    ],
    ['a fresh sign-in', expectSession, 'app'],
    [
      'the installed start address',
      () => {
        window.history.replaceState(null, '', '/es?source=pwa');
      },
      'app',
    ],
  ])('the pre-paint script marks the document for %s', (_name, arrange, expected) => {
    arrange();

    // The script is a constant of this repository, run here the way the page runs it.
    runInThisContext(ENTRY_SCRIPT);

    expect(document.documentElement.dataset.entry).toBe(expected);
  });
});
