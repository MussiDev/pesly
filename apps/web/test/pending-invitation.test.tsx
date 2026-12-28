// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { beforeEach, describe, expect, it } from 'vitest';
import ClaimPage from '../src/app/[locale]/(app)/groups/claim/page';
import JoinPage from '../src/app/[locale]/(app)/groups/join/page';
import { InvitationNotice } from '../src/features/groups/components/invitation-notice';
import {
  INVITATION_STORAGE_KEY,
  readPendingInvitation,
  savePendingInvitation,
} from '../src/features/groups/pending-invitation';
import { AuthenticatedShellContainer } from '../src/features/shell/containers/authenticated-shell-container';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es, en } = CATALOGS;
const TOKEN = 'C'.repeat(43);
const OTHER = 'D'.repeat(43);
const HOUR = 60 * 60 * 1000;
const GROUP_ID = '3f0c1a52-6a43-4e0e-9a33-6f1f2b5d7a10';
const GROUP = {
  id: GROUP_ID,
  name: 'Casa',
  defaultRateType: 'blue',
  role: 'member',
  memberCount: 2,
  createdAt: '2026-10-02T15:30:00.000Z',
};

beforeEach(() => {
  window.localStorage.clear();
});

describe('pending invitation storage', () => {
  it('keeps the invitation for one hour and removes it after', () => {
    savePendingInvitation('join', TOKEN, 1000);
    expect(readPendingInvitation(1000 + HOUR - 1)).toEqual({ kind: 'join', token: TOKEN });
    expect(readPendingInvitation(1000 + HOUR)).toBeNull();
    expect(window.localStorage.getItem(INVITATION_STORAGE_KEY)).toBeNull();
  });

  it('does not keep a token that is not one', () => {
    savePendingInvitation('join', 'not-a-token');
    expect(window.localStorage.getItem(INVITATION_STORAGE_KEY)).toBeNull();
  });

  it.each([
    'nope',
    'null',
    JSON.stringify({ kind: 'admin', token: TOKEN, expiresAt: Date.now() + HOUR }),
    JSON.stringify({ kind: 'join', token: '../x', expiresAt: Date.now() + HOUR }),
  ])('drops a stored value it cannot trust: %s', (raw) => {
    window.localStorage.setItem(INVITATION_STORAGE_KEY, raw);
    expect(readPendingInvitation()).toBeNull();
    expect(window.localStorage.getItem(INVITATION_STORAGE_KEY)).toBeNull();
  });
});

function session(emailVerified: boolean) {
  return {
    status: 200,
    body: {
      user: {
        id: 'u1',
        email: 'ana@example.com',
        emailVerified,
        language: 'es',
        timeZone: 'America/Argentina/Buenos_Aires',
      },
    },
  };
}
const SIGNED_OUT = { status: 401, body: { code: 'UNAUTHENTICATED' } };

function renderShellAt(path: string) {
  return renderApp(
    <PathnameContext.Provider value={`/es${path}`}>
      <AuthenticatedShellContainer>
        <p>private content</p>
      </AuthenticatedShellContainer>
    </PathnameContext.Provider>,
  );
}

describe('the authenticated shell and an invitation link', () => {
  it.each(['join', 'claim'] as const)(
    'keeps a %s link opened without a session, out of the address and the redirect',
    async (kind) => {
      window.history.replaceState(null, '', `/es/groups/${kind}#token=${TOKEN}`);
      stubApi({ 'GET /auth/session': SIGNED_OUT });
      const { router } = renderShellAt(`/groups/${kind}`);
      await waitFor(() => {
        expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
      });
      expect(window.location.href).not.toContain(TOKEN);
      expect(readPendingInvitation()).toEqual({ kind, token: TOKEN });
    },
  );

  it('keeps the link of someone who still has to verify their email', async () => {
    window.history.replaceState(null, '', `/es/groups/join#token=${TOKEN}`);
    stubApi({ 'GET /auth/session': session(false) });
    const { router } = renderShellAt('/groups/join');
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/check-your-email');
    });
    expect(readPendingInvitation()).toEqual({ kind: 'join', token: TOKEN });
  });

  it('takes a verified user with a pending invitation to it, without the token in the address', async () => {
    savePendingInvitation('claim', TOKEN);
    stubApi({ 'GET /auth/session': session(true) });
    const { router } = renderShellAt('/');
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/groups/claim');
    });
  });

  it('leaves a link opened by a signed-in user to the page', async () => {
    savePendingInvitation('claim', OTHER);
    window.history.replaceState(null, '', `/es/groups/join#token=${TOKEN}`);
    stubApi({ 'GET /auth/session': session(true) });
    const { router } = renderShellAt('/groups/join');
    expect(await screen.findByText('private content')).toBeDefined();
    expect(router.replace).not.toHaveBeenCalled();
    expect(window.location.hash).toBe(`#token=${TOKEN}`);
  });
});

describe('resuming an invitation', () => {
  it.each([
    ['join', JoinPage],
    ['claim', ClaimPage],
  ] as const)('asks before accepting a resumed %s link', async (kind, Page) => {
    savePendingInvitation(kind, TOKEN);
    const { calls } = stubApi({ [`POST /groups/${kind}`]: { status: 200, body: GROUP } });
    const { router } = renderApp(<Page />);
    const accept = await screen.findByRole('button', { name: es.groups.join[kind].accept });
    expect(calls).toHaveLength(0);
    await userEvent.click(accept);
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith(`/es/groups/${GROUP_ID}`);
    });
    expect(calls).toEqual([{ method: 'POST', path: `/groups/${kind}`, body: { token: TOKEN } }]);
    expect(readPendingInvitation()).toBeNull();
  });

  it('forgets a declined invitation without sending it', async () => {
    savePendingInvitation('join', TOKEN);
    const { calls } = stubApi({});
    const { router } = renderApp(<JoinPage />);
    await userEvent.click(await screen.findByRole('button', { name: es.groups.join.decline }));
    expect(router.replace).toHaveBeenCalledWith('/es/groups');
    expect(calls).toHaveLength(0);
    expect(readPendingInvitation()).toBeNull();
  });

  it('forgets an invitation the API rejects', async () => {
    savePendingInvitation('join', TOKEN);
    stubApi({ 'POST /groups/join': { status: 400, body: { code: 'TOKEN_INVALID' } } });
    renderApp(<JoinPage />);
    await userEvent.click(await screen.findByRole('button', { name: es.groups.join.join.accept }));
    expect(await screen.findByText(es.groups.join.join.invalid)).toBeDefined();
    expect(readPendingInvitation()).toBeNull();
  });

  it('keeps the invitation after a network failure', async () => {
    savePendingInvitation('join', TOKEN);
    stubApi({ 'POST /groups/join': 'network-error' });
    renderApp(<JoinPage />);
    await userEvent.click(await screen.findByRole('button', { name: es.groups.join.join.accept }));
    expect(await screen.findByRole('button', { name: es.app.retry })).toBeDefined();
    expect(readPendingInvitation()).not.toBeNull();
  });

  it('keeps the link when the session ended before the request', async () => {
    window.history.replaceState(null, '', `/es/groups/join#token=${TOKEN}`);
    stubApi({ 'POST /groups/join': SIGNED_OUT });
    renderApp(<JoinPage />);
    expect(await screen.findByText(es.groups.join.signIn)).toBeDefined();
    expect(readPendingInvitation()).toEqual({ kind: 'join', token: TOKEN });
  });

  it('keeps another invitation when a different link is used', async () => {
    savePendingInvitation('claim', OTHER);
    window.history.replaceState(null, '', `/es/groups/join#token=${TOKEN}`);
    stubApi({ 'POST /groups/join': { status: 200, body: GROUP } });
    const { router } = renderApp(<JoinPage />);
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalled();
    });
    expect(readPendingInvitation()).toEqual({ kind: 'claim', token: OTHER });
  });
});

describe('the invitation notice on the account screens', () => {
  it('shows nothing without an invitation', () => {
    const { container } = renderApp(<InvitationNotice />);
    expect(container.textContent).not.toContain(es.auth.invitation.title);
  });

  it.each([
    ['es', es],
    ['en', en],
  ] as const)('tells the visitor about it and lets them decline (%s)', async (locale, catalog) => {
    savePendingInvitation('join', TOKEN);
    renderApp(<InvitationNotice />, { locale });
    expect(await screen.findByText(catalog.auth.invitation.title)).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: catalog.auth.invitation.decline }));
    expect(screen.queryByText(catalog.auth.invitation.title)).toBeNull();
    expect(readPendingInvitation()).toBeNull();
  });
});
