// @vitest-environment happy-dom
import { addMonths } from '@pesly/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { GroupDetailContainer } from '../src/features/groups/containers/group-detail-container';
import {
  emptyGroupMonthRoutes,
  groupMonthKeys,
  missingAccountKey,
  settlementFixture,
} from './support/group-month-routes';
import { API_ORIGIN, CATALOGS, renderApp, stubApi } from './support/render-app';
import { spokenText } from './support/spoken-text';

// Near the fixtures: a date of another year shows its year. Set before `MONTH` reads the clock.
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-15T12:00:00.000Z') });
afterAll(() => {
  vi.useRealTimers();
});

const { en, es } = CATALOGS;
const GROUP_ID = '55555555-5555-4555-8555-555555555555';
const ANA = '11111111-1111-4111-8111-111111111111';
const BRUNO = '22222222-2222-4222-8222-222222222222';
const FOOD = '66666666-6666-4666-8666-666666666661';
const GET_GROUP = `GET /groups/${GROUP_ID}`;
const GET_BALANCES = `GET /groups/${GROUP_ID}/balances`;
const GET_RECENT = `GET /groups/${GROUP_ID}/expenses?limit=5`;
const GET_OPTIONS = `GET /groups/${GROUP_ID}/expense-options`;
const ACCOUNTS = 'GET /accounts?archived=false&limit=100';
const SETTLEMENTS = `POST /groups/${GROUP_ID}/settlements`;
const RECORD_BUTTON = /Record payment from Bruno to Ana/;
const MONTH = groupMonthKeys(GROUP_ID);
const LOAD_CALLS = [
  GET_BALANCES,
  GET_GROUP,
  GET_OPTIONS,
  GET_RECENT,
  MONTH.summary,
  MONTH.settlements,
  missingAccountKey(GROUP_ID),
].sort();

const member = (id: string, displayName: string) => ({
  id,
  displayName,
  isGhost: false,
  role: 'member',
  joinedAt: '2026-10-01T00:00:00.000Z',
});

const detail = {
  id: GROUP_ID,
  name: 'Flatmates',
  defaultRateType: 'blue',
  role: 'member',
  memberCount: 2,
  createdAt: '2026-10-01T00:00:00.000Z',
  selfMemberId: ANA,
  members: [member(ANA, 'Ana'), member(BRUNO, 'Bruno')],
  formerMembers: [],
};

const evenUsd = {
  members: [
    { memberId: ANA, balance: '0' },
    { memberId: BRUNO, balance: '0' },
  ],
  payments: [],
};
const BRUNO_OWES = {
  ARS: {
    members: [
      { memberId: BRUNO, balance: '-150000' },
      { memberId: ANA, balance: '150000' },
    ],
    payments: [{ fromMemberId: BRUNO, toMemberId: ANA, amount: '150000' }],
  },
  USD: evenUsd,
};
const SETTLED = { ARS: evenUsd, USD: evenUsd };

const OPTIONS_BODY = {
  selfMemberId: ANA,
  members: [
    { id: ANA, displayName: 'Ana', isGhost: false, joinedAt: '2026-10-01T00:00:00.000Z' },
    { id: BRUNO, displayName: 'Bruno', isGhost: false, joinedAt: '2026-10-01T00:00:00.000Z' },
  ],
  categories: [
    {
      id: FOOD,
      defaultKey: null,
      name: 'Groceries',
      icon: 'utensils',
      color: 'orange',
      archivedAt: null,
    },
  ],
  defaultSplit: { mode: 'equal' },
  defaultRateType: 'blue',
};

const recentExpense = (n: number) => ({
  id: `88888888-8888-4888-8888-88888888000${String(n)}`,
  groupId: GROUP_ID,
  payerMemberId: BRUNO,
  createdByMemberId: BRUNO,
  amount: '1500050',
  currency: 'ARS',
  occurredAt: '2026-10-05T15:30:00.000Z',
  categoryId: FOOD,
  description: `Expense ${String(n)}`,
  splitMode: 'equal',
  payerMovementId: null,
  createdAt: '2026-10-05T15:30:00.000Z',
  shares: [
    { memberId: ANA, amount: '750025' },
    { memberId: BRUNO, amount: '750025' },
  ],
  version: 1,
});
const page = (...numbers: number[]) => ({
  status: 200,
  body: { items: numbers.map(recentExpense), nextCursor: null },
});

const RECORDED = {
  id: '99999999-9999-4999-8999-999999999999',
  groupId: GROUP_ID,
  fromMemberId: BRUNO,
  toMemberId: ANA,
  currency: 'ARS',
  amount: '150000',
  legs: [],
  occurredAt: '2026-10-11T12:00:00.000Z',
  createdByMemberId: ANA,
  accountId: null,
  rate: null,
  rateSource: null,
  rateType: null,
  createdAt: '2026-10-11T12:00:00.000Z',
  version: 1,
};
const ACCOUNT_LIST = {
  items: [],
  availableTotals: { ARS: '0', USD: '0' },
  netWorthTotals: { ARS: '0', USD: '0' },
  debtTotals: { ARS: '0', USD: '0' },
  creditCardCount: 0,
  total: 0,
  limit: 100,
  offset: 0,
};

type Routes = Parameters<typeof stubApi>[0];
const routes = (overrides: Routes = {}): Routes => ({
  [GET_GROUP]: { status: 200, body: detail },
  [GET_BALANCES]: { status: 200, body: BRUNO_OWES },
  [GET_RECENT]: page(2, 1),
  [GET_OPTIONS]: { status: 200, body: OPTIONS_BODY },
  [ACCOUNTS]: { status: 200, body: ACCOUNT_LIST },
  ...emptyGroupMonthRoutes(GROUP_ID),
  ...overrides,
});

const open = (locale: 'en' | 'es' = 'en', tab = 'expenses') =>
  renderApp(<GroupDetailContainer groupId={GROUP_ID} />, { locale, search: `tab=${tab}` });

const sectionOf = async (title: string) => {
  const heading = await screen.findByRole('heading', { name: title });
  const section = heading.closest('section');
  if (!section) throw new Error(`No section for ${title}`);
  return section;
};

describe('GroupDetailContainer suggested payments and recent expenses', () => {
  it('shows the suggested payments and the recent expenses on the detail', async () => {
    stubApi(routes());
    open();

    expect(await screen.findByRole('button', { name: RECORD_BUTTON })).toBeTruthy();
    expect(screen.getByText(spokenText('Bruno pays you $ 1,500'))).toBeTruthy();
    expect(await screen.findByText('Expense 2')).toBeTruthy();
    expect(screen.getByText('Expense 1')).toBeTruthy();
    expect(screen.getByRole('link', { name: en.groups.detail.seeAll }).getAttribute('href')).toBe(
      `/en/groups/${GROUP_ID}/expenses`,
    );
  });

  it('issues the group, balances, list, options and month calls once each', async () => {
    const { calls } = stubApi(routes());
    open();
    await screen.findByText('Expense 2');

    expect(calls.map((call) => `${call.method} ${call.path}`).sort()).toEqual(LOAD_CALLS);
  });

  it('opens the settlement form prefilled when Record is pressed', async () => {
    stubApi(routes());
    open();

    await userEvent.click(await screen.findByRole('button', { name: RECORD_BUTTON }));

    const amount = await screen.findByLabelText(en.groups.settlement.fields.amount);
    expect((amount as HTMLInputElement).value).toContain('1500');
    // The direction line of the form names the payer, the payee, the amount and its currency.
    expect(screen.getByText('Bruno pays you $ 1,500', { selector: 'p' })).toBeTruthy();
  });

  it('closes the form and reloads only the balances after a payment is recorded', async () => {
    const { calls } = stubApi(
      routes({
        [GET_BALANCES]: [
          { status: 200, body: BRUNO_OWES },
          { status: 200, body: SETTLED },
        ],
        [SETTLEMENTS]: { status: 201, body: RECORDED },
      }),
    );
    open();
    await screen.findByText('Expense 2');
    expect(await screen.findByText('You are owed $ 1,500')).toBeTruthy();

    await userEvent.click(await screen.findByRole('button', { name: RECORD_BUTTON }));
    await userEvent.click(await screen.findByRole('button', { name: en.groups.settlement.submit }));

    await waitFor(() => {
      expect(screen.getByText(en.groups.detail.ownBalance.settled)).toBeTruthy();
    });
    expect(screen.queryByLabelText(en.groups.settlement.fields.amount)).toBeNull();
    // The own-balance summary follows the reloaded balances (AC-04).
    expect(screen.queryByText('You are owed $ 1,500')).toBeNull();
    const after = calls.slice(calls.findIndex((call) => call.method === 'POST') + 1);
    expect(after.map((call) => `${call.method} ${call.path}`)).toEqual([GET_BALANCES]);
  });

  it('keeps the form open and does not reload the balances when recording fails (error)', async () => {
    const { calls } = stubApi(routes({ [SETTLEMENTS]: { status: 500 } }));
    open();
    await screen.findByText('Expense 2');

    await userEvent.click(await screen.findByRole('button', { name: RECORD_BUTTON }));
    await userEvent.click(await screen.findByRole('button', { name: en.groups.settlement.submit }));

    await screen.findByRole('alert');
    expect(screen.getByLabelText(en.groups.settlement.fields.amount)).toBeTruthy();
    expect(calls.filter((call) => call.path === GET_BALANCES.slice(4))).toHaveLength(1);
  });

  it('shows the settled message when no currency has a payment', async () => {
    stubApi(routes({ [GET_BALANCES]: { status: 200, body: SETTLED } }));
    open();

    expect(await screen.findByText(en.groups.detail.ownBalance.settled)).toBeTruthy();
    expect(screen.queryByRole('button', { name: RECORD_BUTTON })).toBeNull();
  });

  it('shows the empty message and the link when the group has no expenses', async () => {
    stubApi(routes({ [GET_RECENT]: page() }));
    open();

    expect(await screen.findByText(en.groups.detail.recentEmpty)).toBeTruthy();
    expect(
      screen.getByRole('link', { name: en.groups.detail.recentEmptyLink }).getAttribute('href'),
    ).toBe(`/en/groups/${GROUP_ID}/expenses`);
  });

  it('shows a retry in the suggested payments only when the balances call fails (error)', async () => {
    stubApi(routes({ [GET_BALANCES]: { status: 500 } }));
    open();

    const section = await sectionOf(en.groups.detail.suggestedTitle);
    expect(await within(section).findByText(en.groups.detail.sectionFailed)).toBeTruthy();
    expect(await screen.findByText('Expense 2')).toBeTruthy();
    expect(screen.getByText('Bruno')).toBeTruthy();
  });

  it('shows a retry in the recent expenses only when the expenses call fails (error)', async () => {
    stubApi(routes({ [GET_RECENT]: { status: 500 } }));
    open();

    const section = await sectionOf(en.groups.detail.recentTitle);
    expect(await within(section).findByText(en.groups.detail.sectionFailed)).toBeTruthy();
    expect(await screen.findByRole('button', { name: RECORD_BUTTON })).toBeTruthy();
    expect(screen.getByText('Bruno')).toBeTruthy();
  });

  it('retrying the failed expenses section loads it again and leaves the balances alone', async () => {
    const { calls } = stubApi(routes({ [GET_RECENT]: [{ status: 500 }, page(1)] }));
    open();
    const section = await sectionOf(en.groups.detail.recentTitle);

    await userEvent.click(await within(section).findByRole('button', { name: en.app.retry }));

    expect(await screen.findByText('Expense 1')).toBeTruthy();
    expect(calls.filter((call) => call.path === GET_BALANCES.slice(4))).toHaveLength(1);
  });

  it('shows the members and at most 5 skeleton rows while the expenses call is held pending', async () => {
    const { fetch } = stubApi(routes());
    const answer = fetch.getMockImplementation();
    if (answer === undefined) throw new Error('stubApi installs a fetch implementation');
    // The expenses list never answers: everything else does.
    fetch.mockImplementation((url: string, init?: RequestInit) =>
      url.endsWith(GET_RECENT.slice(4))
        ? new Promise<Response>(() => undefined)
        : answer(url, init),
    );
    open();

    expect(await screen.findByText('Bruno')).toBeTruthy();
    const section = await sectionOf(en.groups.detail.recentTitle);
    const skeletons = section.querySelectorAll('[data-slot="skeleton"]');
    expect(skeletons.length).toBeGreaterThan(0);
    expect(skeletons.length).toBeLessThanOrEqual(5);
    expect(screen.queryByText('Expense 2')).toBeNull();
  });

  it('issues the load calls without waiting for any answer to arrive', async () => {
    const { fetch } = stubApi(routes());
    const issued: string[] = [];
    // Nothing ever answers, so every call seen here was started without waiting for another.
    fetch.mockImplementation((url: string, init?: RequestInit) => {
      issued.push(`${init?.method ?? 'GET'} ${url.slice(API_ORIGIN.length)}`);
      return new Promise<Response>(() => undefined);
    });
    open();

    await waitFor(() => {
      expect([...issued].sort()).toEqual(LOAD_CALLS);
    });
  });

  it('shows at most 5 rows, in the order the API sent them', async () => {
    stubApi(routes({ [GET_RECENT]: page(6, 5, 4, 3, 2, 1) }));
    open();

    const section = await sectionOf(en.groups.detail.recentTitle);
    await within(section).findByText('Expense 6');
    const shown = within(section)
      .getAllByRole('listitem')
      .map((row) => /Expense \d/.exec(row.textContent)?.[0]);
    expect(shown).toEqual(['Expense 6', 'Expense 5', 'Expense 4', 'Expense 3', 'Expense 2']);
  });

  it('retrying the failed suggested payments loads the balances again and leaves the expenses alone', async () => {
    const { calls } = stubApi(
      routes({ [GET_BALANCES]: [{ status: 500 }, { status: 200, body: BRUNO_OWES }] }),
    );
    open();
    const section = await sectionOf(en.groups.detail.suggestedTitle);
    expect(await screen.findByText(en.groups.detail.sectionFailed)).toBeTruthy();
    // The own-balance summary falls back to its unavailable text while the balances are missing.
    expect(screen.getByText(en.groups.detail.ownBalance.unavailable)).toBeTruthy();

    await userEvent.click(await within(section).findByRole('button', { name: en.app.retry }));

    expect(await screen.findByRole('button', { name: RECORD_BUTTON })).toBeTruthy();
    expect(screen.getByText('You are owed $ 1,500')).toBeTruthy();
    expect(calls.filter((call) => call.path === GET_RECENT.slice(4))).toHaveLength(1);
  });

  it.each([
    ['balances', GET_BALANCES],
    ['expenses', GET_RECENT],
    ['options', GET_OPTIONS],
  ])('a 404 on the %s call shows the not-found view and neither section', async (_name, key) => {
    stubApi(routes({ [key]: { status: 404, body: { code: 'NOT_FOUND' } } }));
    open();

    expect(await screen.findByText(en.groups.detail.notFound.title)).toBeTruthy();
    expect(screen.queryByText(en.groups.detail.suggestedTitle)).toBeNull();
    expect(screen.queryByText(en.groups.detail.recentTitle)).toBeNull();
  });

  it.each([
    ['balances', GET_BALANCES],
    ['expenses', GET_RECENT],
    ['options', GET_OPTIONS],
  ])('a 401 on the %s call goes to sign-in', async (_name, key) => {
    stubApi(routes({ [key]: { status: 401, body: { code: 'UNAUTHENTICATED' } } }));
    const { router } = open();

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/en/sign-in');
    });
  });

  it('shows a retry in the suggested section when the reload after recording fails (error)', async () => {
    stubApi(
      routes({
        [GET_BALANCES]: [{ status: 200, body: BRUNO_OWES }, { status: 500 }],
        [SETTLEMENTS]: { status: 201, body: RECORDED },
      }),
    );
    open();
    await screen.findByText('Expense 2');

    await userEvent.click(await screen.findByRole('button', { name: RECORD_BUTTON }));
    await userEvent.click(await screen.findByRole('button', { name: en.groups.settlement.submit }));

    expect(await screen.findByText(en.groups.detail.sectionFailed)).toBeTruthy();
    expect(screen.queryByLabelText(en.groups.settlement.fields.amount)).toBeNull();
  });

  it('renders both sections in Spanish', async () => {
    stubApi(routes());
    open('es');

    expect(
      await screen.findByRole('heading', { name: es.groups.detail.suggestedTitle }),
    ).toBeTruthy();
    expect(await screen.findByRole('heading', { name: es.groups.detail.recentTitle })).toBeTruthy();
    expect(screen.getByRole('link', { name: es.groups.detail.seeAll })).toBeTruthy();
    // Amounts and dates use the Spanish format: dot for thousands, comma for decimals, day first.
    expect(await screen.findByText(spokenText(/Bruno te paga \$ 1\.500/))).toBeTruthy();
    expect(screen.getAllByText(/15\.000,50/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/5 (de )?oct/).length).toBeGreaterThan(0);
  });
});

describe('GroupDetailContainer tabs', () => {
  it('opens on the expenses and shows one section at a time, kept in the address', async () => {
    stubApi(routes());
    renderApp(<GroupDetailContainer groupId={GROUP_ID} />, { locale: 'en' });
    const tab = (key: 'expenses' | 'month' | 'group') =>
      screen.findByRole('button', { name: en.groups.detail.tabs[key] });

    expect((await tab('expenses')).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('list', { name: en.groups.detail.membersTitle })).toBeNull();

    await userEvent.click(await tab('group'));
    expect(screen.getByRole('list', { name: en.groups.detail.membersTitle })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: en.groups.detail.recentTitle })).toBeNull();
    expect(window.location.search).toBe('?tab=group');

    await userEvent.click(await tab('expenses'));
    expect(window.location.search).toBe('');
  });

  it('opens on the expenses when the address names no known tab (invalid input)', async () => {
    stubApi(routes());
    open('en', 'nope');
    expect(await screen.findByRole('heading', { name: en.groups.detail.recentTitle })).toBeTruthy();
  });
});

describe('GroupDetailContainer month card', () => {
  const at = (iso: string) => new Date(Date.parse(iso)).toISOString();
  const monthSummary = {
    from: MONTH.from,
    to: MONTH.to,
    currencies: [
      {
        currency: 'ARS',
        total: '900000',
        count: 3,
        categories: [{ categoryId: FOOD, total: '900000', count: 3 }],
        payers: [
          { memberId: ANA, total: '600000', count: 2 },
          { memberId: BRUNO, total: '300000', count: 1 },
        ],
      },
    ],
    categories: [
      {
        id: FOOD,
        defaultKey: null,
        name: 'Súper',
        icon: 'home',
        color: 'blue',
        archivedAt: null,
      },
    ],
  };
  const inside = at(MONTH.to.slice(0, 10) + 'T00:00:00.000Z');
  const before = new Date(Date.parse(MONTH.from) - 1000).toISOString();
  const monthCard = () =>
    screen.findByRole('region', { name: new RegExp(en.groups.detail.month.title) });

  it('shows who paid and the cash payments of the month, stopping at the first older payment', async () => {
    const { calls } = stubApi(
      routes({
        [MONTH.summary]: { status: 200, body: monthSummary },
        [MONTH.settlements]: {
          status: 200,
          body: {
            items: [
              settlementFixture({
                id: 's1',
                fromMemberId: BRUNO,
                toMemberId: ANA,
                amount: '150000',
                occurredAt: inside,
              }),
              settlementFixture({ id: 's2', amount: '0', occurredAt: inside }),
              settlementFixture({
                id: 's3',
                fromMemberId: ANA,
                toMemberId: BRUNO,
                occurredAt: before,
              }),
            ],
            nextCursor: 'next',
            totals: [],
          },
        },
      }),
    );
    open('en', 'month');

    const card = await monthCard();
    expect(await within(card).findByText('Bruno paid you')).toBeTruthy();
    expect(within(card).getByText(en.groups.detail.month.you)).toBeTruthy();
    expect(within(card).getByText('Súper')).toBeTruthy();
    // The consolidated one moved no cash and the older one is outside the month.
    expect(within(card).queryByText('You paid Bruno')).toBeNull();
    expect(calls.filter((call) => call.path.includes('/settlements?limit=50'))).toHaveLength(1);
  });

  it('reads at most four pages of payments and says older ones may be missing', async () => {
    const pageOf = (n: number) => ({
      status: 200,
      body: {
        items: [settlementFixture({ id: `p${String(n)}`, occurredAt: inside })],
        nextCursor: `c${String(n)}`,
        totals: [],
      },
    });
    const { calls } = stubApi(
      routes({
        [MONTH.summary]: { status: 200, body: monthSummary },
        [MONTH.settlements]: pageOf(1),
        [`GET /groups/${GROUP_ID}/settlements?limit=50&cursor=c1`]: pageOf(2),
        [`GET /groups/${GROUP_ID}/settlements?limit=50&cursor=c2`]: pageOf(3),
        [`GET /groups/${GROUP_ID}/settlements?limit=50&cursor=c3`]: pageOf(4),
      }),
    );
    open('en', 'month');

    const card = await monthCard();
    expect(await within(card).findByText(en.groups.detail.month.transfersPartial)).toBeTruthy();
    expect(within(card).getAllByText('You paid Bruno')).toHaveLength(4);
    expect(calls.filter((call) => call.path.includes('/settlements?limit=50'))).toHaveLength(4);
  });

  it('loads the previous month when the user steps back', async () => {
    const previous = groupMonthKeys(GROUP_ID, addMonths(MONTH.from.slice(0, 7), -1));
    const { calls } = stubApi(
      routes({
        [previous.summary]: {
          status: 200,
          body: { from: previous.from, to: previous.to, currencies: [], categories: [] },
        },
      }),
    );
    open('en', 'month');

    const card = await monthCard();
    await within(card).findByText(en.groups.detail.month.empty);
    await userEvent.click(
      within(card).getByRole('button', { name: en.groups.detail.month.previous }),
    );

    await waitFor(() => {
      expect(calls.map((call) => `${call.method} ${call.path}`)).toContain(previous.summary);
    });
    expect(
      within(card)
        .getByRole('button', { name: en.groups.detail.month.next })
        .hasAttribute('disabled'),
    ).toBe(false);
  });

  it('shows a retry when the month fails and loads it again', async () => {
    const { calls } = stubApi(
      routes({
        [MONTH.summary]: [{ status: 500 }, { status: 200, body: monthSummary }],
      }),
    );
    open('en', 'month');

    const card = await monthCard();
    await userEvent.click(await within(card).findByRole('button', { name: en.app.retry }));

    expect(await within(card).findByText('Súper')).toBeTruthy();
    expect(
      calls.filter((call) => call.path.startsWith(`/groups/${GROUP_ID}/expenses/summary`)),
    ).toHaveLength(2);
  });

  it('goes to sign-in when the payments answer 401', async () => {
    stubApi(routes({ [MONTH.settlements]: { status: 401, body: { code: 'UNAUTHENTICATED' } } }));
    const { router } = open('en', 'month');

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/en/sign-in');
    });
  });
});
