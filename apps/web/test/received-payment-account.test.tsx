// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupDetailContainer } from '../src/features/groups/containers/group-detail-container';
import { readDismissedPayments } from '../src/features/groups/received-payment/dismissed-payments';
import { SettlementsHistoryContainer } from '../src/features/groups/settlements-history/settlements-history-container';
import { writeSessionPointer } from '../src/lib/local-store/session-pointer';
import { groupMonthKeys, missingAccountKey, settlementFixture } from './support/group-month-routes';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const t = CATALOGS.es.groups.receivedPayment;
const GROUP_ID = '55555555-5555-4555-8555-555555555555';
const ANA = '11111111-1111-4111-8111-111111111111';
const BRUNO = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const PAYMENT = '88888888-8888-4888-8888-888888888801';
const PESOS = '99999999-9999-4999-8999-999999999901';
const DOLLARS = '99999999-9999-4999-8999-999999999902';
const OLD = '99999999-9999-4999-8999-999999999903';
const LONG_NAME = 'Maximiliano Alejandro Fernández Etcheverry de la Torre';
const SAVE = `PUT /groups/${GROUP_ID}/settlements/${PAYMENT}/receiver-account`;

const member = (id: string, displayName: string) => ({
  id,
  displayName,
  isGhost: false,
  role: 'member',
  joinedAt: '2026-10-01T00:00:00.000Z',
});
const group = {
  id: GROUP_ID,
  name: 'Casa',
  defaultRateType: 'blue',
  role: 'member',
  memberCount: 2,
  createdAt: '2026-10-01T00:00:00.000Z',
  selfMemberId: ANA,
  members: [member(ANA, 'Ana'), member(BRUNO, LONG_NAME)],
  formerMembers: [],
};
const payment = (overrides: Record<string, unknown> = {}) => ({
  ...settlementFixture({
    id: PAYMENT,
    fromMemberId: BRUNO,
    toMemberId: ANA,
    createdByMemberId: BRUNO,
    amount: '345678950',
  }),
  receiverAccountId: null,
  ...overrides,
});
const account = (id: string, name: string, overrides: Record<string, unknown> = {}) => ({
  id,
  name,
  type: 'bank_account',
  currency: 'ARS',
  openingBalance: '0',
  balance: '0',
  includeInAvailable: true,
  archived: false,
  archivedAt: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  ...overrides,
});
const accountPage = (...items: unknown[]) => ({
  status: 200,
  body: {
    items,
    availableTotals: { ARS: '0', USD: '0' },
    netWorthTotals: { ARS: '0', USD: '0' },
    debtTotals: { ARS: '0', USD: '0' },
    creditCardCount: 0,
    total: items.length,
    limit: 100,
    offset: 0,
  },
});
const settlements = (...items: unknown[]) => ({
  status: 200,
  body: { items, nextCursor: null, totals: [] },
});
const ACCOUNTS = {
  'GET /accounts?archived=false&limit=100': accountPage(
    account(PESOS, 'Banco Nación'),
    account(DOLLARS, 'Caja en dólares', { currency: 'USD' }),
    account('99999999-9999-4999-8999-999999999904', 'Visa', { type: 'credit_card' }),
  ),
  'GET /accounts?archived=true&limit=100': accountPage(
    account(OLD, 'Cuenta vieja', { archived: true, archivedAt: '2026-10-02T00:00:00.000Z' }),
  ),
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-15T12:00:00.000Z'));
  window.localStorage.clear();
  writeSessionPointer({ userId: USER, emailVerified: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the question in the group', () => {
  const open = (routes: Record<string, object> = {}) => {
    const stub = stubApi({
      [`GET /groups/${GROUP_ID}`]: { status: 200, body: group },
      [missingAccountKey(GROUP_ID)]: settlements(payment()),
      ...ACCOUNTS,
      ...routes,
    });
    renderApp(<GroupDetailContainer groupId={GROUP_ID} />);
    return stub;
  };
  const prompt = () => screen.findByRole('region', { name: t.title });

  it('asks for the account, chooses none, offers only the ones in its currency and saves', async () => {
    const { calls } = open({
      [SAVE]: { status: 200, body: payment({ receiverAccountId: PESOS }) },
    });
    const region = await prompt();
    expect(region.textContent).toContain(`${LONG_NAME} te pagó`);
    expect(region.textContent).toMatch(/3\.456\.789,50/);

    await userEvent.click(within(region).getByRole('button', { name: /^Elegir cuenta: / }));
    await within(region).findByRole('option', { name: 'Banco Nación' });
    const select = within(region).getByRole<HTMLSelectElement>('combobox', { name: t.field });
    expect(select.value).toBe('');
    expect(within(region).getAllByRole('option')).toHaveLength(2);

    await userEvent.click(within(region).getByRole('button', { name: t.save }));
    expect(within(region).getByRole('alert').textContent).toBe(t.required);
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);

    await userEvent.selectOptions(select, 'Banco Nación');
    await userEvent.click(within(region).getByRole('button', { name: t.save }));
    const status = await within(region).findByRole('status');
    expect(status.textContent).toMatch(/3\.456\.789,50 entró en Banco Nación/);
    expect(document.activeElement).toBe(status);
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({ accountId: PESOS });
    expect(within(region).queryByRole('button')).toBeNull();
  });

  it('is put off on this device, and says where the account can still be chosen', async () => {
    const { calls } = open();
    const region = await prompt();
    await userEvent.click(within(region).getByRole('button', { name: /^Ahora no: / }));
    expect((await within(region).findByRole('status')).textContent).toBe(t.dismissed);
    expect(within(region).getByRole('link', { name: t.history }).getAttribute('href')).toContain(
      `/groups/${GROUP_ID}/settlements`,
    );
    expect(readDismissedPayments(USER)).toEqual([PAYMENT]);
    expect(readDismissedPayments('somebody-else')).toEqual([]);
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('does not ask again for a payment put off before', async () => {
    window.localStorage.setItem(
      `pesly.dismissedPaymentAccounts.${USER}`,
      JSON.stringify([PAYMENT]),
    );
    open();
    await screen.findByRole('heading', { name: 'Casa' });
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: t.title })).toBeNull();
    });
  });

  it('shows nothing when the API does not know the question', async () => {
    open({
      [missingAccountKey(GROUP_ID)]: { status: 400, body: { code: 'VALIDATION_FAILED' } },
    });
    await screen.findByRole('heading', { name: 'Casa' });
    expect(screen.queryByRole('region', { name: t.title })).toBeNull();
  });

  it('keeps the form with a message when the account is refused', async () => {
    open({
      [SAVE]: { status: 400, body: { code: 'GROUP_SETTLEMENT_ACCOUNT_INVALID' } },
    });
    const region = await prompt();
    await userEvent.click(within(region).getByRole('button', { name: /^Elegir cuenta: / }));
    await within(region).findByRole('option', { name: 'Banco Nación' });
    await userEvent.selectOptions(within(region).getByRole('combobox'), PESOS);
    await userEvent.click(within(region).getByRole('button', { name: t.save }));
    expect((await within(region).findByRole('alert')).textContent).toContain(
      CATALOGS.es.errors.groupSettlementAccountInvalid,
    );
    expect(within(region).getByRole<HTMLSelectElement>('combobox').value).toBe(PESOS);
  });

  it('offers to create an account when there is none in that currency', async () => {
    open({
      'GET /accounts?archived=false&limit=100': accountPage(account(PESOS, 'Banco Nación')),
      [missingAccountKey(GROUP_ID)]: settlements(payment({ currency: 'USD' })),
    });
    const region = await prompt();
    await userEvent.click(within(region).getByRole('button', { name: /^Elegir cuenta: / }));
    expect(await within(region).findByText(/cuenta en dólares/)).toBeTruthy();
    expect(within(region).getByRole('link', { name: t.newAccount }).getAttribute('href')).toContain(
      '/accounts/new',
    );
  });

  it('loads the accounts again after a failure', async () => {
    open({
      'GET /accounts?archived=false&limit=100': [
        { status: 500 },
        accountPage(account(PESOS, 'Banco Nación')),
      ],
    });
    const region = await prompt();
    await userEvent.click(within(region).getByRole('button', { name: /^Elegir cuenta: / }));
    expect((await within(region).findByRole('alert')).textContent).toBe(t.accountsFailed);
    await userEvent.click(within(region).getByRole('button', { name: CATALOGS.es.app.retry }));
    expect(await within(region).findByRole('option', { name: 'Banco Nación' })).toBeTruthy();
  });
});

describe('the account on each payment of the history', () => {
  const MONTH = groupMonthKeys;
  const open = (item: unknown, routes: Record<string, object> = {}, search = '') => {
    const { from, to } = MONTH(GROUP_ID, '2026-10');
    const query = new URLSearchParams({ from, to }).toString();
    const stub = stubApi({
      [`GET /groups/${GROUP_ID}`]: { status: 200, body: group },
      [`GET /groups/${GROUP_ID}/settlements?limit=50&${query}`]: settlements(item),
      ...ACCOUNTS,
      ...routes,
    });
    renderApp(<SettlementsHistoryContainer groupId={GROUP_ID} />, { search });
    return stub;
  };

  it('says which account it entered, and changes it or takes it out', async () => {
    const { calls } = open(payment({ receiverAccountId: OLD }), {
      [SAVE]: [
        { status: 200, body: payment({ receiverAccountId: PESOS }) },
        { status: 200, body: payment() },
      ],
    });
    expect(await screen.findByText('Entró en Cuenta vieja')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: /^Cambiar cuenta: / }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: t.field }), PESOS);
    await userEvent.click(screen.getByRole('button', { name: t.save }));
    expect(await screen.findByText('Entró en Banco Nación')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe(t.change);

    await userEvent.click(screen.getByRole('button', { name: /^Cambiar cuenta: / }));
    await userEvent.click(screen.getByRole('button', { name: t.remove }));
    await waitFor(() => {
      expect(screen.queryByText(/^Entró en/)).toBeNull();
    });
    expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
      { accountId: PESOS },
      { accountId: null },
    ]);
  });

  it('asks when somebody else recorded it, and keeps a quiet way to choose after "not now"', async () => {
    open(payment());
    await userEvent.click(await screen.findByRole('button', { name: /^Ahora no: / }));
    expect(screen.queryByText(t.question)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Ahora no: / })).toBeNull();
    expect(screen.getByRole('button', { name: /^Elegir cuenta: / })).toBeTruthy();
  });

  it('does not ask for a payment the person recorded with no account, but lets them choose', async () => {
    open(payment({ createdByMemberId: ANA }));
    expect(await screen.findByRole('button', { name: /^Elegir cuenta: / })).toBeTruthy();
    expect(screen.queryByText(t.question)).toBeNull();
  });

  it('offers nothing to the payer nor with an API that cannot change it', async () => {
    const { calls } = open({ ...payment(), receiverAccountId: undefined });
    expect(await screen.findByText(/te pagó$/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /cuenta: / })).toBeNull();
    expect(calls.some((call) => call.path.startsWith('/accounts'))).toBe(false);
  });

  it('opens on the month a movement brings, and ignores one that is not offered', async () => {
    const { from, to } = MONTH(GROUP_ID, '2026-08');
    const august = `GET /groups/${GROUP_ID}/settlements?limit=50&${new URLSearchParams({ from, to }).toString()}`;
    open(payment(), { [august]: settlements(payment({ amount: '777700' })) }, 'month=2026-08');
    expect(await screen.findByText(/7\.777/)).toBeTruthy();
  });

  it('opens on the current month when the address brings anything else', async () => {
    open(payment(), {}, 'month=zzz');
    expect(await screen.findByText(/3\.456\.789,50/)).toBeTruthy();
  });
});
