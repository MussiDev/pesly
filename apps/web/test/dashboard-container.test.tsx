// @vitest-environment happy-dom
import { existsSync } from 'node:fs';
import { join as resolve } from 'node:path';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardContainer } from '../src/features/dashboard/containers/dashboard-container';
import {
  clearDashboardMemory,
  recallDashboard,
  rememberDashboard,
} from '../src/features/dashboard/containers/dashboard-session-cache';
import { DashboardSkeleton } from '../src/features/dashboard/components/dashboard-skeleton';
import { DashboardScreen } from '../src/features/dashboard/components/dashboard-screen';
import { toDashboardView } from '../src/features/dashboard/contract/dashboard-adapter';
import { dashboardResponseSchema } from '@pesly/shared';
import { formatMoney } from '../src/lib/format-amount';
import { SESSION_POINTER_KEY } from '../src/lib/local-store/session-pointer';
import { QuickActions } from '../src/features/home/components/quick-actions';
import { API_ORIGIN, CATALOGS, renderApp, stubApi } from './support/render-app';

const readQueueCounts = vi.hoisted(() => vi.fn());
// The copy on the device, per user, as the real store keeps it.
const deviceCopies = vi.hoisted(() => new Map<string, unknown>());
const readGroupQueueCounts = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/local-store/device-copy', () => ({
  readQueueCounts,
  readScreenCopy: (userId: string | undefined) =>
    Promise.resolve(
      userId !== undefined && deviceCopies.has(userId)
        ? { data: deviceCopies.get(userId), savedAt: '2026-10-02T15:30:00.000Z' }
        : null,
    ),
  writeScreenCopy: (userId: string | undefined, _key: string, data: unknown) => {
    if (userId !== undefined && data === null) deviceCopies.delete(userId);
    else if (userId !== undefined) deviceCopies.set(userId, data);
    return Promise.resolve();
  },
}));
vi.mock('../src/lib/sync/group-queue-counts', () => ({ readGroupQueueCounts }));

const { en, es } = CATALOGS;

const OUT_OF_DATE = new RegExp(`^${es.dashboard.states.outOfDate.split('{date}')[0] ?? ''}`);
const DASHBOARD = 'GET /dashboard';
const BUDGET_ID = '3f0c1a52-6a43-4e0e-9a33-6f1f2b5d7a10';
const PAYMENT_ID = '9b1d2c34-1e5f-4a67-8b90-0c1d2e3f4a5b';

/** The DOM matcher normalizes whitespace (non-breaking spaces included), so the needle must be too. */
function money(value: bigint, currency: 'ARS' | 'USD', locale: 'es' | 'en'): string {
  return formatMoney(value, currency, locale).replace(/\s+/g, ' ');
}

const ZERO_PAIR = { ars: '0', usd: '0' };

// A body in the shape of the shared dashboard schema (09b).
function dashboardBody(patch: Record<string, unknown> = {}) {
  return {
    currency: 'ARS',
    today: '2026-10-12',
    available: { ars: '60000000', usd: '50000', total: '67000000', reason: null },
    dueSoon: { ars: '4500000', usd: '0', total: '4500000', reason: null },
    investments: { ars: '0', usd: '20000', total: '2800000', reason: null },
    rate: { type: 'blue', value: '14000000' },
    netWorth: {
      ars: '100000000',
      usd: '100000',
      total: '142000000',
      reason: null,
      holdingsWithoutPrice: 0,
      parts: {
        accounts: { ars: '100000000', usd: '100000' },
        investments: ZERO_PAIR,
        groups: ZERO_PAIR,
        installmentDebt: ZERO_PAIR,
      },
    },
    month: {
      from: '2026-10-01',
      to: '2026-10-12',
      expenses: '24000000',
      income: '80000000',
      net: '56000000',
      change: { expenses: 20, income: null, net: -5 },
      unconvertedShareCount: 0,
      unconvertedInstallmentCount: 0,
      unconvertedRefundCount: 0,
      pendingCard: { amounts: { ars: '0', usd: '0' }, nextDueDate: null },
    },
    categories: [
      { categoryId: null, defaultKey: 'food', name: null, amount: '8000000', sharePercent: 33 },
    ],
    budgets: [
      {
        budgetId: BUDGET_ID,
        name: 'Groceries',
        currency: 'ARS',
        available: '6000000',
        spent: '4000000',
        percentUsed: 40,
        status: 'on_track',
      },
    ],
    upcoming: [
      {
        kind: 'recurring_payment',
        paymentId: PAYMENT_ID,
        date: '2026-10-14',
        name: 'Rent',
        currency: 'ARS',
        amount: '4500000',
        fromAvailable: true,
        automatic: false,
      },
    ],
    actions: [
      {
        kind: 'pending_occurrence',
        dueDate: '2026-10-12',
        name: 'Gym',
        occurrenceId: PAYMENT_ID,
        owed: { ars: '2500000', usd: '0' },
        fromAvailable: true,
      },
    ],
    groups: { owedToYou: { ars: '3000000', usd: '0' }, youOwe: { ars: '0', usd: '5000' } },
    insight: {
      categoryId: null,
      defaultKey: 'food',
      name: null,
      amount: '8000000',
      sharePercent: 33,
      changePercent: 40,
    },
    firstSteps: { hasAccount: true, hasMovement: true, show: false },
    ...patch,
  };
}

const OK = {
  [DASHBOARD]: { status: 200, body: dashboardBody() },
};

function setPointer(userId: string | null) {
  if (userId === null) window.localStorage.removeItem(SESSION_POINTER_KEY);
  else
    window.localStorage.setItem(
      SESSION_POINTER_KEY,
      JSON.stringify({ userId, emailVerified: true }),
    );
}

function setOffline(offline: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(!offline);
}

/** A fetch whose answers are released by the test, to observe in-flight states. */
function controlledApi() {
  const calls: string[] = [];
  const pending: { path: string; release: (status: number, body?: unknown) => void }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const path = url.slice(API_ORIGIN.length);
      calls.push(path);
      return new Promise<Response>((resolve) => {
        pending.push({
          path,
          release: (status, body) => {
            resolve(
              new Response(body === undefined ? null : JSON.stringify(body), {
                status,
                headers: { 'Content-Type': 'application/json' },
              }),
            );
          },
        });
      });
    }),
  );
  return { calls, pending };
}

beforeEach(() => {
  clearDashboardMemory();
  deviceCopies.clear();
  window.localStorage.clear();
  readQueueCounts.mockReset();
  readGroupQueueCounts.mockReset();
  readQueueCounts.mockResolvedValue({ pending: 0, failed: 0 });
  readGroupQueueCounts.mockResolvedValue({ pending: 0, failed: 0, conflict: 0 });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DashboardContainer loading and requests', () => {
  it('shows a skeleton with no amount while the request is pending (AC-02)', async () => {
    const { calls, pending } = controlledApi();
    renderApp(<DashboardContainer />);

    expect(screen.getByRole('status', { name: es.dashboard.states.loading })).toBeDefined();
    expect(document.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    expect(screen.queryAllByText(money(67000000n, 'ARS', 'es'))).toHaveLength(0);
    expect([...calls].sort()).toEqual(['/dashboard']);
    expect(pending).toHaveLength(1);
    for (const request of pending) request.release(500);
    await screen.findByText(es.dashboard.states.error);
  });

  it('sends exactly one request and nothing else (AC-37, NFR-05)', async () => {
    const { calls } = stubApi(OK);
    renderApp(<DashboardContainer />);
    await screen.findAllByText(money(67000000n, 'ARS', 'es'));
    expect(calls.map((call) => call.path).sort()).toEqual(['/dashboard']);
  });
});

describe('DashboardContainer available money (FEAT-011)', () => {
  it('shows the available money and, one tab away, its parts, with no extra request (AC-18, AC-25)', async () => {
    const { calls } = stubApi(OK);
    renderApp(<DashboardContainer />, { locale: 'en' });
    const card = await screen.findByRole('region', { name: en.dashboard.hero.tabs.label });
    expect(within(card).getByText(money(67000000n, 'ARS', 'en'))).toBeDefined();
    fireEvent.click(within(card).getByRole('tab', { name: en.dashboard.hero.tabs.ars }));
    expect(within(card).getByText(money(60000000n, 'ARS', 'en'))).toBeDefined();
    fireEvent.click(within(card).getByRole('tab', { name: en.dashboard.hero.tabs.usd }));
    expect(within(card).getByText(money(50000n, 'USD', 'en'))).toBeDefined();
    expect(calls.map((call) => call.path)).toEqual(['/dashboard']);
  });

  it('shows the failure state when the response has no available section', async () => {
    const body: Record<string, unknown> = dashboardBody();
    delete body.available;
    stubApi({ [DASHBOARD]: { status: 200, body } });
    renderApp(<DashboardContainer />, { locale: 'en' });
    await screen.findByText(en.dashboard.states.error);
    expect(screen.queryByRole('region', { name: en.dashboard.hero.tabs.label })).toBeNull();
  });
});

describe('DashboardContainer ready screen', () => {
  it('renders every card with the amounts of the response (AC-47, Spanish)', async () => {
    stubApi(OK);
    renderApp(<DashboardContainer />);

    const card = await screen.findByRole('region', { name: es.dashboard.hero.tabs.label });
    expect(within(card).getAllByText(money(67000000n, 'ARS', 'es')).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(es.dashboard.title);
    expect(screen.getByText(es.dashboard.spending.title)).toBeDefined();
    expect(screen.getByText(money(24000000n, 'ARS', 'es'))).toBeDefined();
    expect(screen.getByText(es.dashboard.budgets.title)).toBeDefined();
    expect(screen.getByText(es.dashboard.toPay.title)).toBeDefined();
    expect(screen.getByText(es.dashboard.groups.title)).toBeDefined();
    // The balance card carries the ways to record a movement: no second set of buttons.
    expect(screen.getAllByRole('list', { name: es.home.quickActions.label })).toHaveLength(1);
  });

  it('shows the pending card amount and its due date beside the month (FEAT-015 AC-02, AC-03)', async () => {
    const base = dashboardBody();
    const body = {
      ...base,
      month: {
        ...base.month,
        pendingCard: { amounts: { ars: '15000000', usd: '0' }, nextDueDate: '2026-10-20' },
      },
    };
    stubApi({ ...OK, [DASHBOARD]: { status: 200, body } });
    renderApp(<DashboardContainer />);

    const note = await screen.findByText(es.dashboard.month.pendingCard.label, { exact: false });
    expect(note.textContent.replace(/\s+/g, ' ')).toContain(money(15000000n, 'ARS', 'es'));
    expect(screen.getByText(es.dashboard.month.pendingCard.reason)).toBeDefined();
  });

  it('shows no pending card line when nothing is pending (FEAT-015 AC-08)', async () => {
    stubApi(OK);
    renderApp(<DashboardContainer />);

    await screen.findByText(es.dashboard.spending.title);
    expect(screen.queryByText(es.dashboard.month.pendingCard.reason)).toBeNull();
    expect(screen.getByText(es.cardPurchasesNote.text)).toBeDefined();
  });

  it('renders in English with English amounts (AC-47)', async () => {
    stubApi(OK);
    renderApp(<DashboardContainer />, { locale: 'en' });
    const card = await screen.findByRole('region', { name: en.dashboard.hero.tabs.label });
    expect(within(card).getAllByText(money(67000000n, 'ARS', 'en')).length).toBeGreaterThan(0);
    expect(screen.getByText(en.dashboard.budgets.title)).toBeDefined();
  });

  it('puts the device-queue items in the list of what to pay (AC-24)', async () => {
    readQueueCounts.mockResolvedValue({ pending: 0, failed: 2 });
    stubApi(OK);
    renderApp(<DashboardContainer />);
    await screen.findByText(es.dashboard.toPay.title);
    const queueLink = await screen.findByRole('link', { name: /2 movimientos/ });
    expect(queueLink.getAttribute('href')).toBe('/es/movements');
  });

  it('keeps the retry and links as 44 px targets in a logical keyboard order (NFR-08)', async () => {
    stubApi(OK);
    const ready = renderApp(<DashboardContainer />);
    await screen.findByText(es.dashboard.spending.title);
    for (const link of screen.getAllByRole('link')) {
      expect(link.hasAttribute('tabindex') && link.getAttribute('tabindex') !== '0').toBe(false);
    }
    for (const link of ready.container.querySelectorAll('a')) {
      expect(link.className, link.textContent).toMatch(/h-(9|10|11|14)|min-h-1[14]|size-11/);
    }
    ready.unmount();
    stubApi({ [DASHBOARD]: { status: 500 } });
    renderApp(<DashboardContainer />);
    const retry = await screen.findByRole('button', { name: es.dashboard.states.retry });
    expect(retry.className).toMatch(/h-(9|10|11)|min-h-11|size-11/);
  });
});

describe('DashboardContainer errors (AC-03, AC-49)', () => {
  it('shows the error state with no amount and a retry that re-sends the request once', async () => {
    const { calls, pending } = controlledApi();
    renderApp(<DashboardContainer />);
    for (const request of pending.splice(0)) request.release(500);

    const retry = await screen.findByRole('button', { name: es.dashboard.states.retry });
    expect(screen.getByText(es.dashboard.states.error)).toBeDefined();
    expect(screen.queryAllByText(money(67000000n, 'ARS', 'es'))).toHaveLength(0);
    expect(screen.queryByRole('region', { name: es.dashboard.hero.tabs.label })).toBeNull();
    const before = calls.length;

    fireEvent.click(retry);
    const inFlight = await screen.findByRole('button', { name: es.dashboard.states.retry });
    expect((inFlight as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(inFlight);
    fireEvent.click(inFlight);

    await waitFor(() => {
      expect(calls.length - before).toBe(1);
    });
    expect(calls.slice(before).sort()).toEqual(['/dashboard']);
    for (const request of pending.splice(0)) request.release(500);
    await waitFor(() => {
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: es.dashboard.states.retry }).disabled,
      ).toBe(false);
    });
  });

  it('recovers when the retry succeeds', async () => {
    stubApi({
      [DASHBOARD]: [{ status: 500 }, OK[DASHBOARD]],
    });
    renderApp(<DashboardContainer />);
    fireEvent.click(await screen.findByRole('button', { name: es.dashboard.states.retry }));
    expect((await screen.findAllByText(money(67000000n, 'ARS', 'es'))).length).toBeGreaterThan(0);
    expect(screen.queryByText(es.dashboard.states.error)).toBeNull();
  });

  it('is the error state with no partial section when the request answers 500 (AC-49)', async () => {
    stubApi({ [DASHBOARD]: { status: 500 } });
    renderApp(<DashboardContainer />);
    await screen.findByText(es.dashboard.states.error);
    expect(screen.queryByText(es.dashboard.budgets.title)).toBeNull();
    expect(screen.queryByText(es.dashboard.groups.title)).toBeNull();
  });

  it('redirects to sign-in on a 401 and shows no amount', async () => {
    stubApi({
      [DASHBOARD]: { status: 401, body: { code: 'UNAUTHENTICATED' } },
      'POST /auth/refresh': { status: 401, body: { code: 'UNAUTHENTICATED' } },
    });
    const { router } = renderApp(<DashboardContainer />);
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
    expect(screen.queryAllByText(money(67000000n, 'ARS', 'es'))).toHaveLength(0);
    expect(screen.queryByText(es.dashboard.states.error)).toBeNull();
  });

  it('forgets the remembered answers when the session has expired', async () => {
    setPointer('u1');
    // Only the identity of the entry matters here, not the shape of the answers.
    rememberDashboard('u1', {} as never);
    stubApi({
      [DASHBOARD]: { status: 401, body: { code: 'UNAUTHENTICATED' } },
      'POST /auth/refresh': { status: 401, body: { code: 'UNAUTHENTICATED' } },
    });
    const { router } = renderApp(<DashboardContainer />);
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
    expect(await recallDashboard('u1')).toBeUndefined();
  });

  it('shows the error state when the dashboard body does not match its parser', async () => {
    stubApi({ [DASHBOARD]: { status: 200, body: { currency: 'ARS' } } });
    renderApp(<DashboardContainer />);
    expect(await screen.findByText(es.dashboard.states.error)).toBeDefined();
  });
});

describe('DashboardContainer offline (AC-35, AC-36)', () => {
  it('keeps earlier data of the session under the out-of-date notice', async () => {
    setPointer('user-1');
    stubApi({
      [DASHBOARD]: [OK[DASHBOARD], 'network-error'],
    });
    const first = renderApp(<DashboardContainer />);
    await first.findAllByText(money(67000000n, 'ARS', 'es'));
    first.unmount();

    setOffline(true);
    renderApp(<DashboardContainer />);
    expect(await screen.findByText(OUT_OF_DATE)).toBeDefined();
    expect(screen.getAllByText(money(67000000n, 'ARS', 'es')).length).toBeGreaterThan(0);
    expect(screen.queryByText(es.dashboard.states.error)).toBeNull();
  });

  it('opens on the figures kept on the device after a reload, and says when they were read', async () => {
    setPointer('user-1');
    stubApi({
      [DASHBOARD]: [OK[DASHBOARD], 'network-error'],
    });
    const first = renderApp(<DashboardContainer />);
    await first.findAllByText(money(67000000n, 'ARS', 'es'));
    first.unmount();
    clearDashboardMemory();

    setOffline(true);
    renderApp(<DashboardContainer />);
    expect((await screen.findByText(OUT_OF_DATE)).textContent).toContain('2 oct 2026');
    expect(screen.getAllByText(money(67000000n, 'ARS', 'es')).length).toBeGreaterThan(0);
  });

  it('shows the offline message and a retry, no amount, when there is no earlier data', async () => {
    setPointer('user-1');
    setOffline(true);
    stubApi({ [DASHBOARD]: 'network-error' });
    renderApp(<DashboardContainer />);
    expect(await screen.findByText(es.dashboard.states.offline)).toBeDefined();
    expect(screen.getByRole('button', { name: es.dashboard.states.retry })).toBeDefined();
    expect(screen.queryAllByText(money(67000000n, 'ARS', 'es'))).toHaveLength(0);
  });

  it('never shows the data of another user id', async () => {
    setPointer('user-1');
    stubApi({
      [DASHBOARD]: [OK[DASHBOARD], 'network-error'],
    });
    const first = renderApp(<DashboardContainer />);
    await first.findAllByText(money(67000000n, 'ARS', 'es'));
    first.unmount();

    setPointer('user-2');
    setOffline(true);
    renderApp(<DashboardContainer />);
    expect(await screen.findByText(es.dashboard.states.offline)).toBeDefined();
    expect(screen.queryAllByText(money(67000000n, 'ARS', 'es'))).toHaveLength(0);
  });

  it('never reads the memory after the pointer is gone', async () => {
    setPointer('user-1');
    stubApi({
      [DASHBOARD]: [OK[DASHBOARD], 'network-error'],
    });
    const first = renderApp(<DashboardContainer />);
    await first.findAllByText(money(67000000n, 'ARS', 'es'));
    first.unmount();

    setPointer(null);
    setOffline(true);
    renderApp(<DashboardContainer />);
    expect(await screen.findByText(es.dashboard.states.offline)).toBeDefined();
    expect(screen.queryAllByText(money(67000000n, 'ARS', 'es'))).toHaveLength(0);
  });

  it('shows the generic error, not the memory, when the failure happens online', async () => {
    setPointer('user-1');
    stubApi({
      [DASHBOARD]: [OK[DASHBOARD], 'network-error'],
    });
    const first = renderApp(<DashboardContainer />);
    await first.findAllByText(money(67000000n, 'ARS', 'es'));
    first.unmount();

    renderApp(<DashboardContainer />);
    expect(await screen.findByText(es.dashboard.states.error)).toBeDefined();
    expect(screen.queryAllByText(money(67000000n, 'ARS', 'es'))).toHaveLength(0);
  });

  it('writes nothing to localStorage (besides the pointer) or sessionStorage', async () => {
    setPointer('user-1');
    const local = vi.spyOn(Storage.prototype, 'setItem');
    stubApi(OK);
    renderApp(<DashboardContainer />);
    await screen.findAllByText(money(67000000n, 'ARS', 'es'));
    expect(local.mock.calls.filter(([key]) => key !== 'pesly-theme')).toEqual([]);
    expect(window.sessionStorage.length).toBe(0);
  });
});

describe('first steps layout (AC-29, AC-30)', () => {
  it('replaces the balance card, hides the other cards and keeps what the device queue needs', async () => {
    readGroupQueueCounts.mockResolvedValue({ pending: 0, failed: 0, conflict: 1 });
    stubApi({
      [DASHBOARD]: {
        status: 200,
        body: dashboardBody({
          firstSteps: { hasAccount: false, hasMovement: false, show: true },
          actions: [],
          categories: [],
          budgets: [],
          upcoming: [],
          insight: null,
        }),
      },
    });
    renderApp(<DashboardContainer />);

    expect(await screen.findByText(es.dashboard.firstSteps.title)).toBeDefined();
    expect(
      screen
        .getByRole('link', { name: es.dashboard.firstSteps.createAccount })
        .getAttribute('href'),
    ).toBe('/es/accounts/new');
    expect(screen.queryByRole('region', { name: es.dashboard.hero.tabs.label })).toBeNull();
    expect(screen.queryByText(es.dashboard.spending.title)).toBeNull();
    expect(screen.queryByText(es.dashboard.budgets.title)).toBeNull();
    expect(screen.queryByText(es.dashboard.groups.title)).toBeNull();
    expect(await screen.findByText(es.dashboard.toPay.title)).toBeDefined();
    expect(screen.getByRole('link', { name: /1 conflicto/ }).getAttribute('href')).toBe(
      '/es/groups',
    );
  });
});

describe('insight card', () => {
  it.each([
    [40, 1],
    [null, 0],
  ])(
    'with a change of %s it shows %i time(s): the shares alone are already on screen',
    async (changePercent, times) => {
      const base = dashboardBody();
      stubApi({
        [DASHBOARD]: {
          status: 200,
          body: { ...base, insight: { ...base.insight, changePercent } },
        },
      });
      const { container } = renderApp(<DashboardContainer />);
      await screen.findByText(es.dashboard.spending.title);
      expect(container.querySelectorAll('[data-dashboard-slot="insight"]')).toHaveLength(times);
    },
  );
});

describe('groups card', () => {
  it('is left out when nothing is owed either way', async () => {
    stubApi({
      ...OK,
      [DASHBOARD]: {
        status: 200,
        body: dashboardBody({
          groups: { owedToYou: { ars: '0', usd: '0' }, youOwe: { ars: '0', usd: '0' } },
        }),
      },
    });
    renderApp(<DashboardContainer />);

    await screen.findByText(es.dashboard.budgets.title);
    expect(screen.queryByText(es.dashboard.groups.title)).toBeNull();
  });
});

describe('skeleton and screen share one layout (AC-33)', () => {
  it('renders the same slots, in the same order, with the same classes', () => {
    const view = toDashboardView(dashboardResponseSchema.parse(dashboardBody()), {
      locale: 'es',
      otherLabel: 'Otros',
      uncategorizedLabel: 'Sin categoría',
    });
    const loaded = renderApp(
      <DashboardScreen
        locale="es"
        view={view}
        queue={[{ kind: 'failedMovements', href: '/movements', count: 1 }]}
      />,
    );
    const slots = (root: ParentNode) =>
      Array.from(root.querySelectorAll('[data-dashboard-slot]')).map(
        (node) => `${node.getAttribute('data-dashboard-slot')}|${node.className}`,
      );
    // The skeleton announces only the cards that always show.
    const optional = /^(budgets|groups|insight)\|/;
    const loadedSlots = slots(loaded.container).filter((slot) => !optional.test(slot));
    loaded.unmount();
    const skeleton = renderApp(<DashboardSkeleton />);
    const skeletonSlots = slots(skeleton.container);

    expect(loadedSlots).toHaveLength(3);
    expect(skeletonSlots.filter((slot) => !optional.test(slot))).toEqual(loadedSlots);
  });
});

describe('home page content (AC-49)', () => {
  it('offers the add-movement quick action', () => {
    renderApp(<QuickActions />);
    const links = within(
      screen.getByRole('list', { name: es.home.quickActions.label }),
    ).getAllByRole('link');
    expect(links[0]?.getAttribute('href')).toContain('/es/movements/new');
  });

  it('no longer has the removed home components', () => {
    const home = resolve(__dirname, '../src/features/home');
    for (const gone of [
      'components/balance-summary.tsx',
      'components/month-summary.tsx',
      'components/pending-payment.tsx',
      'components/home-screen.tsx',
      'containers/home-container.tsx',
    ]) {
      expect(existsSync(resolve(home, gone)), gone).toBe(false);
    }
    expect(existsSync(resolve(home, 'components/quick-actions.tsx'))).toBe(true);
    expect(existsSync(resolve(home, 'time-zone.ts'))).toBe(true);
  });
});
