// @vitest-environment happy-dom
import {
  addMonths,
  formatMoney,
  type AccountResponse,
  type CategoryResponse,
  type MovementResponse,
} from '@pesly/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MovementsContainer } from '../src/features/movements/containers/movements-container';
import { formatRate } from '../src/features/movements/format-rate';
import {
  enqueueMovement,
  loadQueue,
  markRejected,
  queueDelete,
  queueEdit,
  type QueuedRequest,
} from '../src/lib/local-store/queue';
import { loadRecentMovements, saveReferenceData } from '../src/lib/local-store/reference-cache';
import { writeSessionPointer } from '../src/lib/local-store/session-pointer';
import { openLocalStore, type LocalStore } from '../src/lib/local-store/stores';
import { MOVEMENT_QUEUED_EVENT, QUEUE_CHANGED_EVENT } from '../src/lib/sync/sync-events';
import { CATALOGS, renderApp, stubApi } from './support/render-app';
import { openRows } from './support/open-rows';
import { category as categoryFixture, uuid } from './support/category-fixtures';

const { es, en } = CATALOGS;

const TIME_ZONE = 'America/Argentina/Buenos_Aires';

const PROFILE = 'GET /profile';
const ACTIVE_ACCOUNTS = 'GET /accounts?archived=false&limit=100';
const ARCHIVED_ACCOUNTS = 'GET /accounts?archived=true&limit=100';
const ACTIVE_CATEGORIES = 'GET /categories?archived=false&limit=100';
const ARCHIVED_CATEGORIES = 'GET /categories?archived=true&limit=100';
const FIRST_PAGE = 'GET /movements?limit=100';
const SECOND_PAGE = 'GET /movements?limit=100&offset=100';

const CAJA_ID = uuid(1);
const DOLARES_ID = uuid(2);
const COMIDA_ID = uuid(11);
const VIEJA_ID = uuid(12);

function account(overrides: Partial<AccountResponse> = {}): AccountResponse {
  return {
    id: CAJA_ID,
    name: 'Caja',
    type: 'cash',
    currency: 'ARS',
    openingBalance: '0',
    balance: '0',
    includeInAvailable: true,
    archived: false,
    archivedAt: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

function accountPage(items: AccountResponse[]) {
  return {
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
  };
}

function categoryPage(items: CategoryResponse[]) {
  return { status: 200, body: { items, total: items.length, limit: 100, offset: 0 } };
}

function movement(overrides: Record<string, unknown> = {}) {
  return {
    id: uuid(500),
    type: 'expense',
    accountId: CAJA_ID,
    categoryId: COMIDA_ID,
    destinationAccountId: null,
    amount: '150050',
    destinationAmount: null,
    occurredAt: '2026-10-02T15:30:00.000Z',
    note: null,
    rate: '12505000',
    rateSource: 'automatic',
    rateType: 'blue',
    createdAt: '2026-10-02T15:31:00.000Z',
    tags: [],
    ...overrides,
  };
}

function movementPage(items: unknown[], total = items.length, offset = 0) {
  return { status: 200, body: { items, total, limit: 100, offset, groupLinks: {} } };
}

const ARCHIVED_ACCOUNT = account({
  id: DOLARES_ID,
  name: 'Dolares viejos',
  currency: 'USD',
  archived: true,
  archivedAt: '2026-10-01T10:00:00.000Z',
});

function routes(overrides: Record<string, Parameters<typeof stubApi>[0][string]> = {}) {
  return {
    [PROFILE]: {
      status: 200,
      body: {
        displayName: 'Ana',
        email: 'ana@example.com',
        twoFactorEnabled: false,
        deletionReauth: 'password',
        preferences: {
          defaultRateType: 'blue',
          displayCurrency: 'ARS',
          timeZone: TIME_ZONE,
          language: 'es',
        },
      },
    },
    [ACTIVE_ACCOUNTS]: accountPage([account()]),
    [ARCHIVED_ACCOUNTS]: accountPage([ARCHIVED_ACCOUNT]),
    [ACTIVE_CATEGORIES]: categoryPage([
      categoryFixture({ id: COMIDA_ID, kind: 'expense', name: 'Comida', icon: 'utensils' }),
    ]),
    [ARCHIVED_CATEGORIES]: categoryPage([
      categoryFixture({
        id: VIEJA_ID,
        kind: 'income',
        name: 'Vieja',
        icon: 'utensils',
        archived: true,
        archivedAt: '2026-10-01T10:00:00.000Z',
      }),
    ]),
    [FIRST_PAGE]: movementPage([]),
    ...overrides,
  };
}

/** Testing Library normalizes the no-break spaces Intl emits in the rendered text. */
const plain = (text: string) => text.replace(/\s+/g, ' ');

const rows = () => screen.getAllByRole('listitem');

/** The Amount of a row: its direction and its text (sign, direction label for screen readers, figure). */
function amountOf(row: HTMLElement) {
  const amount = row.querySelector('[data-slot="amount"]');
  if (amount === null) throw new Error('Expected an Amount in the row');
  return { kind: amount.getAttribute('data-kind'), text: plain(amount.textContent) };
}

const rateLine = (rate: bigint, locale: 'es' | 'en') =>
  (locale === 'es' ? es : en).movements.list.rate.replace('{rate}', formatRate(rate, locale));

describe('MovementsContainer', () => {
  it('lists movements newest first with names, amounts and currencies, the frozen rate only on the USD row, including archived ones (AC-01, AC-04, AC-14)', async () => {
    const newest = movement({ id: uuid(502), note: 'Almuerzo' });
    const older = movement({
      id: uuid(501),
      type: 'income',
      accountId: DOLARES_ID,
      categoryId: VIEJA_ID,
      amount: '20000',
      occurredAt: '2026-10-01T02:00:00.000Z',
      rate: '9000000',
    });
    const { calls } = stubApi(routes({ [FIRST_PAGE]: movementPage([newest, older]) }));
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText('Almuerzo');
    const [first, second] = rows();
    if (first === undefined || second === undefined) throw new Error('Expected two rows');

    expect(within(first).getByText('Comida')).toBeDefined();
    expect(within(first).getByText('Caja')).toBeDefined();
    expect(amountOf(first)).toEqual({
      kind: 'expense',
      text: `−${es.movements.types.expense}${plain(formatMoney(150050n, 'ARS', 'es'))}`,
    });
    // An ARS-account row hides the frozen rate: it stays stored, the list does not show it.
    expect(within(first).queryByText(rateLine(12505000n, 'es'))).toBeNull();
    expect(within(first).queryByText(/Cotizaci/)).toBeNull();
    expect(within(first).getByText(/12:30/)).toBeDefined();
    expect(within(first).queryByText(/15:30/)).toBeNull();

    // The archived account and category still name the movement; income is signed positive.
    expect(within(second).getByText('Vieja')).toBeDefined();
    expect(within(second).getByText('Dolares viejos')).toBeDefined();
    expect(amountOf(second)).toEqual({
      kind: 'income',
      text: `+${es.movements.types.income}${plain(formatMoney(20000n, 'USD', 'es'))}`,
    });
    // A USD-account row shows the rate that was frozen on the movement.
    expect(within(second).getByText(rateLine(9000000n, 'es'))).toBeDefined();
    // 02:00 UTC is still the previous day in Buenos Aires (23:00).
    expect(within(second).getByText(/23:00/)).toBeDefined();

    expect(calls.map((call) => call.path)).toEqual(
      expect.arrayContaining([
        '/movements?limit=100',
        '/accounts?archived=false&limit=100',
        '/accounts?archived=true&limit=100',
        '/categories?archived=false&limit=100',
        '/categories?archived=true&limit=100',
      ]),
    );
  });

  it('formats in the active locale', async () => {
    const usd = movement({ id: uuid(503), accountId: DOLARES_ID, categoryId: VIEJA_ID });
    stubApi(routes({ [FIRST_PAGE]: movementPage([movement(), usd]) }));
    renderApp(<MovementsContainer />, { locale: 'en', search: 'period=all' });

    await screen.findAllByRole('listitem');
    const [ars] = rows();
    if (ars === undefined) throw new Error('Expected a row');
    expect(amountOf(ars)).toEqual({
      kind: 'expense',
      text: `−${en.movements.types.expense}${plain(formatMoney(150050n, 'ARS', 'en'))}`,
    });
    // Only the USD row carries the rate line, in the English wording.
    expect(
      screen.getAllByText(en.movements.list.rate.replace('{rate}', formatRate(12505000n, 'en'))),
    ).toHaveLength(1);
  });

  it('shows the empty state with a link to the entry screen', async () => {
    stubApi(routes());
    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(await screen.findByText(es.movements.list.empty)).toBeDefined();
    const link = screen.getByRole('link', { name: es.movements.list.newMovement });
    expect(link.getAttribute('href')).toBe('/es/movements/new');
  });

  it('"show more" loads the next page of at most 100 and stops when the total is reached (AC-14)', async () => {
    const page = (start: number, count: number) =>
      Array.from({ length: count }, (_, index) =>
        movement({ id: uuid(1000 + start + index), note: `Nota ${start + index}` }),
      );
    const { calls } = stubApi(
      routes({
        [FIRST_PAGE]: movementPage(page(0, 100), 150),
        [SECOND_PAGE]: movementPage(page(100, 50), 150, 100),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    expect(await screen.findByText('Nota 0')).toBeDefined();
    expect(rows()).toHaveLength(100);
    await user.click(screen.getByRole('button', { name: es.movements.list.showMore }));

    expect(await screen.findByText('Nota 149')).toBeDefined();
    expect(rows()).toHaveLength(150);
    expect(screen.queryByRole('button', { name: es.movements.list.showMore })).toBeNull();
    expect(
      calls.filter((call) => call.path.startsWith('/movements?')).map((call) => call.path),
    ).toEqual(['/movements?limit=100', '/movements?limit=100&offset=100']);
  });

  it('sends the user to sign-in when the session is gone (error path)', async () => {
    stubApi(routes({ [FIRST_PAGE]: { status: 401, body: { code: 'UNAUTHENTICATED' } } }));
    const { router } = renderApp(<MovementsContainer />, { search: 'period=all' });

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });

  it('shows the generic message with a retry when the first load fails (error path)', async () => {
    const { calls } = stubApi(
      routes({
        [FIRST_PAGE]: [{ status: 500 }, movementPage([movement({ note: 'Almuerzo' })])],
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(await screen.findByText(es.ui.error.advice)).toBeDefined();
    await userEvent.setup().click(screen.getByRole('button', { name: es.app.retry }));

    expect(await screen.findByText('Almuerzo')).toBeDefined();
    expect(screen.queryByText(es.ui.error.advice)).toBeNull();
    expect(calls.filter((call) => call.path === '/movements?limit=100')).toHaveLength(2);
  });

  it('keeps the rows and shows the generic message with a retry when "show more" fails (error path)', async () => {
    const page = (start: number, count: number) =>
      Array.from({ length: count }, (_, index) =>
        movement({ id: uuid(2000 + start + index), note: `Nota ${start + index}` }),
      );
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage(page(0, 100), 101),
        [SECOND_PAGE]: [{ status: 500 }, movementPage(page(100, 1), 101, 100)],
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText('Nota 0');
    await user.click(screen.getByRole('button', { name: es.movements.list.showMore }));

    expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
    expect(rows()).toHaveLength(100);
    await user.click(screen.getByRole('button', { name: es.movements.list.showMore }));

    expect(await screen.findByText('Nota 100')).toBeDefined();
    expect(rows()).toHaveLength(101);
    expect(screen.queryByText(es.errors.unexpected)).toBeNull();
  });

  it('shows placeholders for an unknown account or category and does not fail (error path)', async () => {
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage([
          movement({ accountId: uuid(77), categoryId: uuid(78), note: 'Huérfano' }),
        ]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText('Huérfano');
    const [row] = rows();
    if (row === undefined) throw new Error('Expected a row');
    expect(within(row).getByText(es.movements.list.unknownAccount)).toBeDefined();
    expect(within(row).getByText(es.movements.list.unknownCategory)).toBeDefined();
    expect(within(row).getByText(/1\.500,50/)).toBeDefined();
  });

  it('does not repeat a row when a movement created between pages shifts the offset', async () => {
    const all = Array.from({ length: 101 }, (_, index) =>
      movement({ id: uuid(3000 + index), note: `Nota ${index}` }),
    );
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage(all.slice(0, 100), 101),
        // The boundary row (index 99) comes again because a new movement pushed it down.
        [SECOND_PAGE]: movementPage(all.slice(99), 101, 100),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText('Nota 0');
    await userEvent.setup().click(screen.getByRole('button', { name: es.movements.list.showMore }));

    expect(await screen.findByText('Nota 100')).toBeDefined();
    expect(rows()).toHaveLength(101);
    expect(screen.getAllByText('Nota 99')).toHaveLength(1);
  });

  it('sends the user to sign-in when the session is gone during "show more" (error path)', async () => {
    const page = Array.from({ length: 100 }, (_, index) =>
      movement({ id: uuid(4000 + index), note: `Nota ${index}` }),
    );
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage(page, 101),
        [SECOND_PAGE]: { status: 401, body: { code: 'UNAUTHENTICATED' } },
      }),
    );
    const { router } = renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText('Nota 0');
    await userEvent.setup().click(screen.getByRole('button', { name: es.movements.list.showMore }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
    expect(rows()).toHaveLength(100);
  });

  it('reads exactly six requests on load, one per list (no N+1)', async () => {
    const { calls } = stubApi(
      routes({
        [FIRST_PAGE]: movementPage(
          Array.from({ length: 5 }, (_, index) =>
            movement({ id: uuid(5000 + index), note: `Nota ${index}` }),
          ),
        ),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText('Nota 4');
    // Five reference lists, the page and the totals of the same filters.
    await waitFor(() => {
      expect(calls).toHaveLength(7);
    });
    expect(calls.filter((call) => call.path === '/movements/summary')).toHaveLength(1);
  });

  it('pages accounts and categories beyond 100 until the total is reached', async () => {
    const accounts = (from: number, count: number) =>
      Array.from({ length: count }, (_, index) =>
        account({ id: uuid(6000 + from + index), name: `Cuenta ${from + index}` }),
      );
    const categories = (from: number, count: number) =>
      Array.from({ length: count }, (_, index) =>
        categoryFixture({
          id: uuid(7000 + from + index),
          name: `Rubro ${from + index}`,
          icon: 'utensils',
        }),
      );
    const accountsPage = (items: AccountResponse[], total: number, offset: number) => ({
      status: 200,
      body: { ...accountPage(items).body, total, offset },
    });
    const { calls } = stubApi(
      routes({
        [FIRST_PAGE]: movementPage([
          movement({ accountId: uuid(6000 + 149), categoryId: uuid(7000 + 120), note: 'Lejano' }),
        ]),
        [ACTIVE_ACCOUNTS]: accountsPage(accounts(0, 100), 150, 0),
        [`${ACTIVE_ACCOUNTS}&offset=100`]: accountsPage(accounts(100, 50), 150, 100),
        // The stale total promises more, but the next page is empty: the loop must stop.
        [ACTIVE_CATEGORIES]: {
          status: 200,
          body: { items: categories(0, 100), total: 130, limit: 100, offset: 0 },
        },
        [`${ACTIVE_CATEGORIES}&offset=100`]: {
          status: 200,
          body: { items: categories(100, 21), total: 130, limit: 100, offset: 100 },
        },
        [`${ACTIVE_CATEGORIES}&offset=121`]: {
          status: 200,
          body: { items: [], total: 130, limit: 100, offset: 121 },
        },
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText('Lejano');
    const [row] = rows();
    if (row === undefined) throw new Error('Expected a row');
    expect(within(row).getByText('Cuenta 149')).toBeDefined();
    expect(within(row).getByText('Rubro 120')).toBeDefined();
    const paths = calls.map((call) => call.path);
    expect(paths).toContain('/accounts?archived=false&limit=100&offset=100');
    expect(paths).toContain('/categories?archived=false&limit=100&offset=121');
    expect(paths).not.toContain('/categories?archived=false&limit=100&offset=221');
  });

  it('falls back to the default zone when the profile zone is invalid (error path)', async () => {
    const base = routes();
    const profile = base[PROFILE];
    stubApi({
      ...base,
      [PROFILE]: {
        status: 200,
        body: {
          ...profile.body,
          preferences: { ...profile.body.preferences, timeZone: 'Not/AZone' },
        },
      },
      [FIRST_PAGE]: movementPage([movement({ note: 'Almuerzo' })]),
    });
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText('Almuerzo');
    const [row] = rows();
    if (row === undefined) throw new Error('Expected a row');
    // 15:30 UTC in the default zone (Buenos Aires, UTC-3).
    expect(within(row).getByText(/12:30/)).toBeDefined();
  });

  it('marks the list as a list and the show-more button busy while loading', async () => {
    const page = Array.from({ length: 100 }, (_, index) =>
      movement({ id: uuid(8000 + index), note: `Nota ${index}` }),
    );
    stubApi(routes({ [FIRST_PAGE]: movementPage(page, 101) }));
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText('Nota 0');
    expect(screen.getByRole('list').tagName).toBe('UL');
    expect(screen.getByRole('list').getAttribute('role')).toBe('list');
    const button = screen.getByRole('button', { name: es.movements.list.showMore });
    expect(button.getAttribute('aria-busy')).toBe('false');
  });

  describe('transfers and exchanges (03c)', () => {
    const AHORRO_ID = uuid(3);
    const MEP_ID = uuid(4);
    const transfer = (overrides: Record<string, unknown> = {}) =>
      movement({
        id: uuid(601),
        type: 'transfer',
        categoryId: null,
        destinationAccountId: AHORRO_ID,
        amount: '500000',
        destinationAmount: '500000',
        rate: null,
        rateSource: null,
        rateType: null,
        occurredAt: '2026-10-02T15:30:00.000Z',
        ...overrides,
      });
    const exchange = (overrides: Record<string, unknown> = {}) =>
      movement({
        id: uuid(602),
        type: 'exchange',
        categoryId: null,
        destinationAccountId: MEP_ID,
        amount: '1250000',
        destinationAmount: '1000',
        rate: '125000000',
        rateSource: 'implied',
        rateType: null,
        occurredAt: '2026-10-03T15:30:00.000Z',
        ...overrides,
      });
    const withAccounts = (items: unknown[]) =>
      routes({
        [ACTIVE_ACCOUNTS]: accountPage([
          account(),
          account({ id: AHORRO_ID, name: 'Ahorro' }),
          account({ id: MEP_ID, name: 'Dolar MEP', currency: 'USD' }),
        ]),
        [FIRST_PAGE]: movementPage(items),
      });

    it('lists a transfer and an exchange newest first among expenses and income with both account names and currencies (AC-08)', async () => {
      const expense = movement({ id: uuid(603), occurredAt: '2026-10-01T15:30:00.000Z' });
      stubApi(withAccounts([exchange(), transfer(), expense]));
      renderApp(<MovementsContainer />, { search: 'period=all' });

      await screen.findByText(es.movements.list.exchangeTitle, { selector: 'div' });
      const [first, second, third] = rows();
      if (first === undefined || second === undefined || third === undefined) {
        throw new Error('Expected three rows');
      }
      expect(within(first).getByText(es.movements.list.exchangeTitle)).toBeDefined();
      expect(within(first).getByText('Caja')).toBeDefined();
      expect(within(first).getByText('Dolar MEP')).toBeDefined();
      expect(within(first).getByText(plain(formatMoney(-1250000n, 'ARS', 'es')))).toBeDefined();
      expect(within(first).getByText(`+${plain(formatMoney(1000n, 'USD', 'es'))}`)).toBeDefined();

      expect(within(second).getByText(es.movements.list.transferTitle)).toBeDefined();
      expect(within(second).getByText('Caja')).toBeDefined();
      expect(within(second).getByText('Ahorro')).toBeDefined();
      expect(within(second).getByText(plain(formatMoney(-500000n, 'ARS', 'es')))).toBeDefined();
      expect(within(second).getByText(/12:30/)).toBeDefined();
      expect(within(second).queryByText(/\+/)).toBeNull();

      expect(within(third).getByText('Comida')).toBeDefined();
    });

    it('an exchange row shows the implied rate with 4 decimals while an ARS expense row hides the rate (AC-05, AC-08)', async () => {
      stubApi(withAccounts([exchange(), movement({ id: uuid(604) })]));
      renderApp(<MovementsContainer />, { search: 'period=all' });

      await screen.findByText(es.movements.list.exchangeTitle, { selector: 'div' });
      const [first, second] = rows();
      if (first === undefined || second === undefined) throw new Error('Expected two rows');
      expect(
        within(first).getByText(
          es.movements.list.rate.replace('{rate}', formatRate(12500n * 10000n, 'es', 4)),
        ),
      ).toBeDefined();
      expect(within(second).queryByText(/12\.505/)).toBeNull();
      expect(within(second).queryByText(/Cotizaci|Tipo de cambio/)).toBeNull();
    });

    it('a transfer to an archived destination shows its name (AC-08)', async () => {
      stubApi(
        routes({
          [FIRST_PAGE]: movementPage([transfer({ destinationAccountId: DOLARES_ID })]),
        }),
      );
      renderApp(<MovementsContainer />, { search: 'period=all' });

      await screen.findByText(es.movements.list.transferTitle, { selector: 'div' });
      const [row] = rows();
      if (row === undefined) throw new Error('Expected a row');
      expect(within(row).getByText('Dolares viejos')).toBeDefined();
    });

    it('a destination id missing from the loaded sets shows the placeholder and does not fail (error path, AC-08)', async () => {
      stubApi(
        routes({ [FIRST_PAGE]: movementPage([transfer({ destinationAccountId: uuid(99) })]) }),
      );
      renderApp(<MovementsContainer />, { search: 'period=all' });

      await screen.findByText(es.movements.list.transferTitle, { selector: 'div' });
      const [row] = rows();
      if (row === undefined) throw new Error('Expected a row');
      expect(within(row).getByText(es.movements.list.unknownAccount)).toBeDefined();
      expect(within(row).getByText('Caja')).toBeDefined();
      expect(screen.queryByText(es.errors.unexpected)).toBeNull();
    });

    it('a 401 redirects to sign in and a server error keeps the transfer rows with the generic message (error path, AC-08)', async () => {
      const page = Array.from({ length: 100 }, (_, index) =>
        transfer({ id: uuid(7000 + index), note: `Nota ${index}` }),
      );
      stubApi(
        withAccountsPaged(page, [
          { status: 500 },
          { status: 401, body: { code: 'UNAUTHENTICATED' } },
        ]),
      );
      const { router } = renderApp(<MovementsContainer />, { search: 'period=all' });
      const user = userEvent.setup();

      await screen.findByText('Nota 0');
      await user.click(screen.getByRole('button', { name: es.movements.list.showMore }));
      expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
      expect(rows()).toHaveLength(100);
      await user.click(screen.getByRole('button', { name: es.movements.list.showMore }));
      await waitFor(() => {
        expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
      });
      expect(rows()).toHaveLength(100);
    });

    function withAccountsPaged(page: unknown[], second: Parameters<typeof stubApi>[0][string]) {
      return routes({
        [ACTIVE_ACCOUNTS]: accountPage([account(), account({ id: AHORRO_ID, name: 'Ahorro' })]),
        [FIRST_PAGE]: movementPage(page, 101),
        [SECOND_PAGE]: second,
      });
    }
  });
});

const FIRST_PAGE_PATH = '/movements?limit=100';
const TREE_PARENT_ID = uuid(21);
const TREE_CHILD_ID = uuid(22);
const SIGN_IN = '/es/sign-in';

/** The URL the list asks for with these filters, in the order the API client writes them. */
function listPath(query = '') {
  return `/movements?limit=100${query === '' ? '' : `&${query}`}`;
}

const listCalls = (calls: { method: string; path: string }[]) =>
  calls.filter((call) => call.path.startsWith('/movements?')).map((call) => call.path);

/** Without the unfiltered page asked for the copy on the device. */
const filteredCalls = (calls: { method: string; path: string }[]) =>
  listCalls(calls).filter((path) => path !== '/movements?limit=100');

const filterField = (name: string) => screen.getByLabelText<HTMLSelectElement>(name);
const typeChip = (type: 'expense' | 'income' | 'transfer' | 'exchange') =>
  within(screen.getByRole('group', { name: es.movements.filters.type })).getByRole('button', {
    name: es.movements.filters.types[type],
  });

describe('day totals', () => {
  it('shows the net figure of a day, and nothing when currencies are mixed or none is spending', async () => {
    const stubs = routes({
      [FIRST_PAGE]: movementPage([
        movement({ id: uuid(611), note: 'Cena', amount: '150050' }),
        movement({ id: uuid(612), type: 'income', note: 'Cobro', amount: '50050' }),
      ]),
    });
    stubApi(stubs);
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText('Cena');
    expect(screen.getByText(plain(formatMoney(-100000n, 'ARS', 'es')))).toBeDefined();
  });

  it('shows no day figure for a day with a single movement: the row already carries it', async () => {
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage([movement({ id: uuid(613), note: 'Solo', amount: '150050' })]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });

    const row = await screen.findByText('Solo');
    const day = row.closest('section');
    if (day === null) throw new Error('Expected the day section');
    expect(within(day).getAllByText(/1\.500,50/)).toHaveLength(1);
  });
});

describe('MovementsContainer search', () => {
  it('narrows the loaded rows by note or category as the user types, and says so when nothing matches', async () => {
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage([
          movement({ id: uuid(601), note: 'Almuerzo' }),
          movement({ id: uuid(602), note: 'Cine' }),
        ]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText('Almuerzo');
    const search = screen.getByRole('searchbox', { name: es.movements.list.searchLabel });
    await user.type(search, 'cine');
    expect(screen.queryByText('Almuerzo')).toBeNull();
    expect(screen.getByText('Cine')).toBeDefined();

    await user.clear(search);
    await user.type(search, 'zzz');
    expect(screen.getByText(es.movements.filters.noMatch)).toBeDefined();
  });
});

describe('MovementsContainer filters (DISC-001-03d)', () => {
  const filteredRoutes = (extra: Record<string, Parameters<typeof stubApi>[0][string]> = {}) =>
    routes({
      [ACTIVE_CATEGORIES]: categoryPage([
        categoryFixture({ id: COMIDA_ID, kind: 'expense', name: 'Comida', icon: 'utensils' }),
        categoryFixture({ id: TREE_PARENT_ID, kind: 'expense', name: 'Hogar', icon: 'utensils' }),
        categoryFixture({
          id: TREE_CHILD_ID,
          kind: 'expense',
          parentId: TREE_PARENT_ID,
          name: 'Alquiler',
          icon: 'utensils',
        }),
      ]),
      ...Object.fromEntries(
        Object.entries(extra).map(([key, answer]) => [
          key.startsWith('/') ? `GET ${key}` : key,
          answer,
        ]),
      ),
    });

  it('sends account, category, dates, type and tag together and shows only the returned rows (AC-01)', async () => {
    const full = listPath(
      `accountId=${CAJA_ID}&categoryId=${COMIDA_ID}&from=2026-10-01&to=2026-10-31&type=expense&tag=Viaje`,
    );
    const { calls } = stubApi(
      filteredRoutes({
        [FIRST_PAGE]: movementPage([movement({ id: uuid(601), note: 'Sin filtro' })]),
        [full]: movementPage([movement({ id: uuid(602), note: 'Con filtro' })]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText('Sin filtro');
    await user.selectOptions(filterField(es.movements.filters.account), CAJA_ID);
    await user.selectOptions(filterField(es.movements.filters.category), COMIDA_ID);
    fireEvent.change(filterField(es.movements.filters.from), { target: { value: '2026-10-01' } });
    fireEvent.change(filterField(es.movements.filters.to), { target: { value: '2026-10-31' } });
    await user.click(typeChip('expense'));
    await user.type(screen.getByLabelText(es.movements.tags.label), 'Viaje{Enter}');

    expect(await screen.findByText('Con filtro')).toBeDefined();
    expect(screen.queryByText('Sin filtro')).toBeNull();
    expect(listCalls(calls).at(-1)).toBe(full);
  });

  it('opens a category from the totals: the list narrows to its expenses, and income lets it go', async () => {
    const summaryRow = { currency: 'ARS', type: 'expense', amount: '150050', count: 1 };
    const { calls } = stubApi(
      filteredRoutes({
        'GET /movements/summary': {
          status: 200,
          body: { rows: [{ ...summaryRow, categoryId: COMIDA_ID }] },
        },
        [`GET /movements/summary?categoryId=${COMIDA_ID}&type=expense`]: {
          status: 200,
          body: { rows: [{ ...summaryRow, categoryId: COMIDA_ID }] },
        },
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Ver solo Comida' }));
    await waitFor(() => {
      expect(listCalls(calls)).toContain(listPath(`categoryId=${COMIDA_ID}&type=expense`));
    });
    expect(calls.map((call) => call.path)).toContain(
      `/movements/summary?categoryId=${COMIDA_ID}&type=expense`,
    );

    // The totals carry no expense/income switch of their own: the type chips are that control.
    expect(screen.queryByRole('group', { name: es.movements.summary.breakdownKind })).toBeNull();
    await user.click(typeChip('income'));
    await waitFor(() => {
      expect(listCalls(calls).at(-1)).toBe(listPath('type=income'));
    });
  });

  it('steps through months from the totals: each month reloads the list with its first and last day', async () => {
    const { calls } = stubApi(
      filteredRoutes({
        'GET /movements/summary': { status: 200, body: { rows: [] } },
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();
    const period = await screen.findByRole('group', { name: es.movements.summary.period });
    const monthRange = () => {
      const match = /from=(\d{4}-\d{2})-01&to=(\d{4}-\d{2})-(\d{2})/.exec(
        filteredCalls(calls).at(-1) ?? '',
      );
      return match === null ? undefined : { from: match[1], to: match[2], last: match[3] };
    };

    // From the whole history, the month button narrows the list to the current month.
    await user.click(
      within(period).getByRole('button', { name: es.movements.summary.periods.byMonth }),
    );
    await waitFor(() => {
      expect(monthRange()).toBeDefined();
    });
    const chosen = monthRange();
    expect(chosen?.from).toBe(chosen?.to);
    // The stepper already names the month: no date chip repeats it.
    expect(screen.queryByRole('list', { name: es.movements.filters.active })).toBeNull();

    await user.click(
      within(period).getByRole('button', { name: es.movements.summary.periods.previous }),
    );
    await waitFor(() => {
      expect(monthRange()?.from).not.toBe(chosen?.from);
    });
    // The control stays mounted while the month loads: the keyboard keeps its place on it.
    expect(document.activeElement).toBe(
      within(period).getByRole('button', { name: es.movements.summary.periods.previous }),
    );
    const previous = monthRange();
    expect(previous?.from).toBe(previous?.to);
    expect(previous?.from).toBe(addMonths(chosen?.from ?? '', -1));

    await user.click(
      within(period).getByRole('button', { name: es.movements.summary.periods.all }),
    );
    await waitFor(() => {
      expect(listCalls(calls).at(-1)).toBe(listPath());
    });
  });

  it('a parent category is sent once by its id and the subcategory rows that come back are shown (AC-02)', async () => {
    const byParent = listPath(`categoryId=${TREE_PARENT_ID}`);
    const { calls } = stubApi(
      filteredRoutes({
        [byParent]: movementPage([movement({ categoryId: TREE_CHILD_ID, note: 'Julio' })]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText(es.movements.list.empty);
    const options = within(filterField(es.movements.filters.category)).getAllByRole('option');
    const labels = options.map((option) => option.textContent.trim());
    // A parent is offered as such, with its subcategory right under it.
    expect(labels.indexOf('Alquiler')).toBe(labels.indexOf('Hogar') + 1);
    await userEvent
      .setup()
      .selectOptions(filterField(es.movements.filters.category), TREE_PARENT_ID);

    const row = (await screen.findByText('Julio')).closest('li');
    if (row === null) throw new Error('Expected a row');
    expect(within(row).getByText('Alquiler')).toBeDefined();
    expect(listCalls(calls).filter((path) => path.includes('categoryId'))).toEqual([byParent]);
  });

  it('"show more" keeps the filters and clearing them reloads the unfiltered list (AC-01)', async () => {
    const filtered = listPath(`accountId=${CAJA_ID}`);
    // The client writes the paging keys before the filters.
    const moreFiltered = `/movements?limit=100&offset=100&accountId=${CAJA_ID}`;
    const page = (start: number, count: number) =>
      Array.from({ length: count }, (_, index) =>
        movement({ id: uuid(9000 + start + index), note: `Fila ${start + index}` }),
      );
    const { calls } = stubApi(
      filteredRoutes({
        [FIRST_PAGE]: movementPage([movement({ note: 'Compras varias' })]),
        [filtered]: movementPage(page(0, 100), 150),
        [moreFiltered]: movementPage(page(100, 50), 150, 100),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText('Compras varias');
    await user.selectOptions(filterField(es.movements.filters.account), CAJA_ID);
    await screen.findByText('Fila 0');
    await user.click(screen.getByRole('button', { name: es.movements.list.showMore }));
    await screen.findByText('Fila 149');
    expect(filteredCalls(calls)).toEqual([filtered, moreFiltered]);

    await user.click(screen.getByRole('button', { name: es.movements.filters.clear }));

    expect(await screen.findByText('Compras varias')).toBeDefined();
    expect(listCalls(calls).at(-1)).toBe(FIRST_PAGE_PATH);
    expect(filterField(es.movements.filters.account).value).toBe('');
  });

  it('an empty filtered result shows the no-matches message and a way back, not the empty-history message (AC-07)', async () => {
    stubApi(
      filteredRoutes({
        [FIRST_PAGE]: movementPage([movement({ note: 'Compras varias' })]),
        [listPath('type=income')]: movementPage([]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText('Compras varias');
    await user.click(typeChip('income'));

    expect(await screen.findByText(es.movements.filters.noMatch)).toBeDefined();
    expect(screen.queryByText(es.movements.list.empty)).toBeNull();
    await user.click(screen.getByRole('button', { name: es.movements.filters.showAll }));
    expect(await screen.findByText('Compras varias')).toBeDefined();
    expect(screen.queryByText(es.movements.filters.noMatch)).toBeNull();
  });

  it('refuses a from after the to and sends no request (invalid input, AC-01)', async () => {
    const { calls } = stubApi(filteredRoutes());
    renderApp(<MovementsContainer />, { search: 'period=all' });
    await screen.findByText(es.movements.list.empty);
    const before = filteredCalls(calls).length;

    fireEvent.change(filterField(es.movements.filters.from), { target: { value: '2026-10-10' } });
    fireEvent.change(filterField(es.movements.filters.to), { target: { value: '2026-10-01' } });

    expect(await screen.findByText(es.movements.filters.invalidRange)).toBeDefined();
    // The first change (from alone) is a valid range and loads; the invalid pair adds nothing.
    expect(filteredCalls(calls).slice(before)).toEqual([listPath('from=2026-10-10')]);
    expect(listCalls(calls).some((path) => path.includes('to='))).toBe(false);

    fireEvent.change(filterField(es.movements.filters.to), { target: { value: '2026-10-20' } });
    await waitFor(() => {
      expect(screen.queryByText(es.movements.filters.invalidRange)).toBeNull();
    });
    expect(listCalls(calls).at(-1)).toBe(listPath('from=2026-10-10&to=2026-10-20'));
  });

  it('a failed filtered request shows the retry state, keeps the filters and recovers (error path, AC-01)', async () => {
    const filtered = listPath(`accountId=${CAJA_ID}`);
    const { calls } = stubApi(
      filteredRoutes({
        [filtered]: [{ status: 500 }, movementPage([movement({ note: 'Recuperada' })])],
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText(es.movements.list.empty);
    await user.selectOptions(filterField(es.movements.filters.account), CAJA_ID);

    expect(await screen.findByText(es.ui.error.advice)).toBeDefined();
    expect(filterField(es.movements.filters.account).value).toBe(CAJA_ID);
    await user.click(screen.getByRole('button', { name: es.app.retry }));

    expect(await screen.findByText('Recuperada')).toBeDefined();
    expect(listCalls(calls).filter((path) => path === filtered)).toHaveLength(2);
    expect(filterField(es.movements.filters.account).value).toBe(CAJA_ID);
  });

  it('discards an answer for older filters that arrives late (error path, AC-01)', async () => {
    const slow = listPath(`accountId=${CAJA_ID}`);
    const fast = listPath(`accountId=${CAJA_ID}&type=income`);
    stubApi(
      filteredRoutes({
        [slow]: movementPage([movement({ id: uuid(701), note: 'Vieja respuesta' })]),
        [fast]: movementPage([movement({ id: uuid(702), note: 'Respuesta nueva' })]),
      }),
    );
    // Hold the first filtered answer until the second one has been shown.
    const real = globalThis.fetch;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      url.endsWith(slow) ? gate.then(() => real(url, init)) : real(url, init),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText(es.movements.list.empty);
    await user.selectOptions(filterField(es.movements.filters.account), CAJA_ID);
    await user.click(typeChip('income'));
    expect(await screen.findByText('Respuesta nueva')).toBeDefined();
    release();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(screen.queryByText('Vieja respuesta')).toBeNull();
    expect(screen.getByText('Respuesta nueva')).toBeDefined();
  });

  it('sends the user to sign-in when a filtered request says the session is gone (error path, AC-07)', async () => {
    stubApi(
      filteredRoutes({
        [listPath('type=income')]: { status: 401, body: { code: 'UNAUTHENTICATED' } },
      }),
    );
    const { router } = renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText(es.movements.list.empty);
    await userEvent.setup().click(typeChip('income'));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith(SIGN_IN);
    });
  });

  it('starts from the filters in the URL and ignores a malformed value (invalid input, AC-01)', async () => {
    const { calls } = stubApi(
      filteredRoutes({
        [listPath(`accountId=${CAJA_ID}&from=2026-10-01`)]: movementPage([
          movement({ note: 'Filtrada' }),
        ]),
      }),
    );
    renderApp(<MovementsContainer />, {
      search: `accountId=${CAJA_ID}&categoryId=nope&from=2026-10-01&to=2026-02-30&type=refund`,
    });

    expect(await screen.findByText('Filtrada')).toBeDefined();
    expect(filteredCalls(calls)).toEqual([listPath(`accountId=${CAJA_ID}&from=2026-10-01`)]);
    expect(filterField(es.movements.filters.account).value).toBe(CAJA_ID);
    expect(filterField(es.movements.filters.category).value).toBe('');
    expect(typeChip('income').getAttribute('aria-pressed')).toBe('false');
  });

  it('writes the filters to the URL so a reload or the back button keeps them', async () => {
    stubApi(filteredRoutes());
    const { router } = renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText(es.movements.list.empty);
    await userEvent.setup().selectOptions(filterField(es.movements.filters.account), CAJA_ID);

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith(
        `/es/movements?accountId=${CAJA_ID}`,
        expect.anything(),
      );
    });
  });

  it('loads the reference data once: changing a filter reloads only the list and the bar keeps its focus', async () => {
    const { calls } = stubApi(
      filteredRoutes({
        [listPath('type=income')]: movementPage([movement({ note: 'Nota de ingreso' })]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText(es.movements.list.empty);
    const type = typeChip('income');
    type.focus();
    await user.click(type);
    await screen.findByText('Nota de ingreso');

    expect(typeChip('income')).toBe(type);
    expect(document.activeElement).toBe(type);
    const reference = calls.filter((call) => !call.path.startsWith('/movements'));
    expect(reference).toHaveLength(5);
    expect(calls.filter((call) => call.path === '/profile')).toHaveLength(1);
  });

  it('moves focus to the filters after "Clear filters" unmounts the button', async () => {
    stubApi(filteredRoutes());
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText(es.movements.list.empty);
    await user.selectOptions(filterField(es.movements.filters.account), CAJA_ID);
    await user.click(await screen.findByRole('button', { name: es.movements.filters.clear }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: es.movements.filters.clear })).toBeNull();
    });
    expect(document.activeElement?.tagName).toBe('SUMMARY');
  });

  it('moves focus to the filters after "Show all movements" unmounts the action', async () => {
    stubApi(
      filteredRoutes({
        [FIRST_PAGE]: movementPage([movement({ note: 'Compras varias' })]),
        [listPath('type=income')]: movementPage([]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText('Compras varias');
    await user.click(typeChip('income'));
    await user.click(await screen.findByRole('button', { name: es.movements.filters.showAll }));

    expect(await screen.findByText('Compras varias')).toBeDefined();
    expect(screen.queryByRole('button', { name: es.movements.filters.showAll })).toBeNull();
    expect(document.activeElement?.tagName).toBe('SUMMARY');
  });

  it('does not take focus on first load or on an ordinary filter change (guard)', async () => {
    stubApi(
      filteredRoutes({
        [listPath('type=income')]: movementPage([movement({ note: 'Nota recibida' })]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText(es.movements.list.empty);
    expect(document.activeElement).toBe(document.body);

    await userEvent.setup().click(typeChip('income'));
    await screen.findByText('Nota recibida');
    expect(document.activeElement).toBe(typeChip('income'));
  });

  it('each row shows its tags as chips (AC-03)', async () => {
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage([
          movement({ id: uuid(801), note: 'Con tags', tags: ['Viaje', 'Auto'] }),
          movement({ id: uuid(802), note: 'Sin tags', tags: [] }),
        ]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });

    await screen.findByText('Con tags');
    const [first, second] = rows();
    if (first === undefined || second === undefined) throw new Error('Expected two rows');
    const group = within(first).getByRole('group', { name: es.movements.list.tags });
    expect(within(group).getByText('Viaje')).toBeDefined();
    expect(within(group).getByText('Auto')).toBeDefined();
    expect(within(second).queryByRole('group')).toBeNull();
  });
});

describe('MovementsContainer: edit and delete (DISC-001-03e)', () => {
  const stored = movement({ id: uuid(500), note: 'Almuerzo' });
  const deletePath = `DELETE /movements/${uuid(500)}`;
  const actions = es.movements.list.actions;

  async function open(answers: Record<string, Parameters<typeof stubApi>[0][string]>) {
    const stub = stubApi(routes(answers));
    const view = renderApp(<MovementsContainer />, { search: 'period=all' });
    await screen.findByText('Almuerzo');
    return { ...stub, ...view };
  }

  it('shows an edit link to the edit route and a delete button on every row (AC-01)', async () => {
    await open({ [FIRST_PAGE]: movementPage([stored]) });

    const link = within(openRows()).getByRole('link', { name: `${actions.edit} Almuerzo` });
    expect(link.getAttribute('href')).toBe(`/es/movements/edit?id=${uuid(500)}`);
    expect(
      within(openRows()).getByRole('button', { name: `${actions.delete} Almuerzo` }),
    ).toBeDefined();
  });

  it('keeps the amount out of the accessible names of the actions (AC-02)', async () => {
    await open({ [FIRST_PAGE]: movementPage([stored]) });

    for (const name of [`${actions.edit} Almuerzo`, `${actions.delete} Almuerzo`]) {
      expect(name).not.toMatch(/\d/);
    }
    expect(screen.queryByRole('button', { name: /1\.500/ })).toBeNull();
  });

  it('asks before deleting, deletes on confirmation and the row disappears after the reload (AC-02)', async () => {
    const { calls } = await open({
      [FIRST_PAGE]: [movementPage([stored]), movementPage([])],
      [deletePath]: { status: 204 },
    });
    const user = userEvent.setup();

    await user.click(
      within(openRows()).getByRole('button', { name: `${actions.delete} Almuerzo` }),
    );
    expect(screen.getByText(actions.confirmDelete)).toBeDefined();
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: actions.confirmDeleteYes }));

    await waitFor(() => {
      expect(screen.queryByText('Almuerzo')).toBeNull();
    });
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1);
    expect(calls.filter((call) => call.path === '/movements?limit=100')).toHaveLength(2);
  });

  it('deletes nothing when the confirmation is cancelled (AC-02)', async () => {
    const { calls } = await open({ [FIRST_PAGE]: movementPage([stored]) });
    const user = userEvent.setup();

    await user.click(
      within(openRows()).getByRole('button', { name: `${actions.delete} Almuerzo` }),
    );
    await user.click(screen.getByRole('button', { name: actions.cancel }));

    expect(screen.queryByText(actions.confirmDelete)).toBeNull();
    expect(screen.getByText('Almuerzo')).toBeDefined();
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
  });

  it('keeps the row and shows the error when the delete fails (error path)', async () => {
    await open({
      [FIRST_PAGE]: movementPage([stored]),
      [deletePath]: { status: 500, body: { code: 'INTERNAL' } },
    });
    const user = userEvent.setup();

    await user.click(
      within(openRows()).getByRole('button', { name: `${actions.delete} Almuerzo` }),
    );
    await user.click(screen.getByRole('button', { name: actions.confirmDeleteYes }));

    expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
    expect(screen.getByText('Almuerzo')).toBeDefined();
    expect(screen.queryByText(actions.confirmDelete)).toBeNull();
  });

  it('reloads the list without an error when the movement was already deleted: 404 (AC-03)', async () => {
    const { calls } = await open({
      [FIRST_PAGE]: [movementPage([stored]), movementPage([])],
      [deletePath]: { status: 404, body: { code: 'NOT_FOUND' } },
    });
    const user = userEvent.setup();

    await user.click(
      within(openRows()).getByRole('button', { name: `${actions.delete} Almuerzo` }),
    );
    await user.click(screen.getByRole('button', { name: actions.confirmDeleteYes }));

    await waitFor(() => {
      expect(screen.queryByText('Almuerzo')).toBeNull();
    });
    expect(screen.queryByText(es.errors.unexpected)).toBeNull();
    expect(calls.filter((call) => call.path === '/movements?limit=100')).toHaveLength(2);
  });

  it('goes to sign in when the delete answers 401 (error path)', async () => {
    const { router } = await open({
      [FIRST_PAGE]: movementPage([stored]),
      [deletePath]: { status: 401, body: { code: 'UNAUTHENTICATED' } },
      'POST /auth/refresh': { status: 401, body: { code: 'UNAUTHENTICATED' } },
    });
    const user = userEvent.setup();

    await user.click(
      within(openRows()).getByRole('button', { name: `${actions.delete} Almuerzo` }),
    );
    await user.click(screen.getByRole('button', { name: actions.confirmDeleteYes }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });
});

describe('MovementsContainer: without connectivity (DISC-001-04a)', () => {
  const ANA = '11111111-1111-4111-8111-111111111111';

  const preferences = {
    defaultRateType: 'blue',
    displayCurrency: 'ARS',
    timeZone: TIME_ZONE,
    language: 'es',
  } as const;

  function setOnline(online: boolean): void {
    Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
  }

  /** What an earlier online visit left on the device: the reference data and the movements. */
  async function seedCopy(movements: unknown[]): Promise<void> {
    const store = await openLocalStore(ANA);
    await saveReferenceData(store, {
      accounts: [account()],
      categories: [
        categoryFixture({ id: COMIDA_ID, kind: 'expense', name: 'Comida', icon: 'utensils' }),
      ],
      tags: [],
      preferences,
      rates: [],
    });
    await replaceMovements(store, movements);
    store.close();
  }

  async function replaceMovements(store: LocalStore, movements: unknown[]): Promise<void> {
    await store.replaceAll('movements', movements);
  }

  async function savedMovements(): Promise<MovementResponse[]> {
    const store = await openLocalStore(ANA);
    const saved = await loadRecentMovements(store);
    store.close();
    return saved;
  }

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    writeSessionPointer({ userId: ANA, emailVerified: true });
    setOnline(true);
  });

  afterEach(() => {
    setOnline(true);
  });

  const recent = (index: number, note: string) =>
    movement({
      id: uuid(600 + index),
      note,
      occurredAt: new Date(Date.UTC(2026, 9, 1, 12, index)).toISOString(),
    });

  it('offline, shows the saved movements with the offline notice and a disabled filter bar (AC-02)', async () => {
    await seedCopy([recent(1, 'Almuerzo'), recent(2, 'Cena')]);
    setOnline(false);
    const { fetch } = stubApi({});

    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(await screen.findByText('Cena')).toBeDefined();
    expect(screen.getByText('Almuerzo')).toBeDefined();
    expect(screen.getByText(es.movements.list.offlineNotice)).toBeDefined();
    expect(screen.getByLabelText<HTMLSelectElement>(es.movements.filters.account).disabled).toBe(
      true,
    );
    expect(within(rows()[0] as HTMLElement).getByText('Comida')).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('saves the movements of an online load that has no filter (FR-02)', async () => {
    stubApi(routes({ [FIRST_PAGE]: movementPage([recent(1, 'Almuerzo'), recent(2, 'Cena')]) }));

    renderApp(<MovementsContainer />, { search: 'period=all' });
    await screen.findByText('Cena');

    await waitFor(async () => {
      expect((await savedMovements()).map((item) => item.note)).toEqual(['Cena', 'Almuerzo']);
    });
  });

  it('never saves a filtered load: the copy is the newest page of the whole history (FR-02)', async () => {
    await seedCopy([recent(1, 'Almuerzo')]);
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage([
          recent(1, 'Almuerzo'),
          recent(2, 'Cena'),
          recent(3, 'Merienda'),
        ]),
        'GET /movements?limit=100&tag=Viaje': movementPage([recent(4, 'Viaje a Salta')]),
      }),
    );

    renderApp(<MovementsContainer />, { search: 'tag=Viaje' });
    await screen.findByText('Viaje a Salta');

    await waitFor(async () => {
      expect((await savedMovements()).map((item) => item.note)).toEqual([
        'Merienda',
        'Cena',
        'Almuerzo',
      ]);
    });
  });

  it('falls back to the saved movements when the first list request fails with a network error (FR-03)', async () => {
    await seedCopy([recent(1, 'Almuerzo')]);
    stubApi(routes({ [FIRST_PAGE]: 'network-error' }));

    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(await screen.findByText('Almuerzo')).toBeDefined();
    expect(screen.getByText(es.movements.list.offlineNotice)).toBeDefined();
  });

  it('offline with nothing saved shows the empty state and the notice, not an error (FR-03)', async () => {
    await seedCopy([]);
    setOnline(false);
    stubApi({});

    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(await screen.findByText(es.movements.list.emptyTitle)).toBeDefined();
    expect(screen.getByText(es.movements.list.offlineNotice)).toBeDefined();
  });

  it('offline with no copy at all shows the connect-once message, not a crash (FR-03)', async () => {
    setOnline(false);
    stubApi({});

    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(await screen.findByText(es.errors.offlineNoCopy)).toBeDefined();
  });
});

describe('MovementsContainer: pending movements (DISC-001-04b)', () => {
  const ANA = '11111111-1111-4111-8111-111111111111';
  const TAXI_ID = uuid(700);

  const preferences = {
    defaultRateType: 'blue',
    displayCurrency: 'ARS',
    timeZone: TIME_ZONE,
    language: 'es',
  } as const;

  function setOnline(online: boolean): void {
    Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
  }

  async function seedCopy(movements: unknown[]): Promise<void> {
    const store = await openLocalStore(ANA);
    await saveReferenceData(store, {
      accounts: [account()],
      categories: [
        categoryFixture({ id: COMIDA_ID, kind: 'expense', name: 'Comida', icon: 'utensils' }),
      ],
      tags: [],
      preferences,
      rates: [],
    });
    await store.replaceAll('movements', movements);
    store.close();
  }

  function taxi(id = TAXI_ID): QueuedRequest {
    return {
      id,
      type: 'expense',
      accountId: CAJA_ID,
      categoryId: COMIDA_ID,
      amount: '250000',
      occurredAt: '2026-10-03T12:00:00.000Z',
      note: 'Taxi',
      rate: { source: 'manual', value: '12505000' },
    };
  }

  async function queue(request: QueuedRequest, rejectedWith?: string): Promise<void> {
    const store = await openLocalStore(ANA);
    await enqueueMovement(store, request, new Date('2026-10-03T12:01:00.000Z'));
    if (rejectedWith !== undefined) await markRejected(store, request.id, rejectedWith);
    store.close();
  }

  const recent = (index: number, note: string) =>
    movement({
      id: uuid(600 + index),
      note,
      occurredAt: new Date(Date.UTC(2026, 9, 1, 12, index)).toISOString(),
    });

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    writeSessionPointer({ userId: ANA, emailVerified: true });
    setOnline(true);
  });

  afterEach(() => {
    setOnline(true);
  });

  it('shows a movement saved offline as pending, ahead of the cached ones (AC-01)', async () => {
    await seedCopy([recent(1, 'Almuerzo')]);
    await queue(taxi());
    setOnline(false);
    stubApi({});

    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(await screen.findByText('Taxi')).toBeDefined();
    const [first, second] = rows();
    expect(within(first as HTMLElement).getByText('Taxi')).toBeDefined();
    expect(within(first as HTMLElement).getByText(es.movements.list.pending)).toBeDefined();
    expect(within(second as HTMLElement).getByText('Almuerzo')).toBeDefined();
    expect(within(second as HTMLElement).queryByText(es.movements.list.pending)).toBeNull();
  });

  it('offers edit and delete on a pending row too (DISC-001-04c AC-01)', async () => {
    await seedCopy([recent(1, 'Almuerzo')]);
    await queue(taxi());
    setOnline(false);
    stubApi({});

    renderApp(<MovementsContainer />, { search: 'period=all' });
    await screen.findByText('Taxi');

    const { edit, delete: remove } = es.movements.list.actions;
    const [pending, cached] = rows() as [HTMLElement, HTMLElement];
    expect(within(openRows(pending)).getByRole('button', { name: `${remove} Taxi` })).toBeDefined();
    expect(within(openRows(pending)).getByRole('link', { name: `${edit} Taxi` })).toBeDefined();
    expect(
      within(openRows(cached)).getByRole('button', { name: `${remove} Almuerzo` }),
    ).toBeDefined();
    expect(within(openRows(cached)).getByRole('link', { name: `${edit} Almuerzo` })).toBeDefined();
  });

  it('shows the movement as pending again after the screen is mounted again (AC-04)', async () => {
    await seedCopy([]);
    await queue(taxi());
    setOnline(false);
    stubApi({});

    const first = renderApp(<MovementsContainer />, { search: 'period=all' });
    await screen.findByText('Taxi');
    first.unmount();
    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(await screen.findByText('Taxi')).toBeDefined();
    expect(screen.getByText(es.movements.list.pending)).toBeDefined();
  });

  it('shows a queued movement once when the loaded page already has it, still pending (FR-05)', async () => {
    await queue(taxi());
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage([
          movement({ id: TAXI_ID, note: 'Taxi', occurredAt: '2026-10-03T12:00:00.000Z' }),
        ]),
      }),
    );

    renderApp(<MovementsContainer />, { search: 'period=all' });
    await screen.findByText('Taxi');

    expect(screen.getAllByText('Taxi')).toHaveLength(1);
    // The queue is read from IndexedDB a moment after the page shows, so the state is awaited.
    expect(await screen.findAllByText(es.movements.list.pending)).toHaveLength(1);
  });

  it('shows the pending movement next to the loaded page online while it has not been sent (FR-04)', async () => {
    await queue(taxi());
    stubApi(routes({ [FIRST_PAGE]: movementPage([recent(1, 'Almuerzo')]) }));

    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(await screen.findByText('Almuerzo')).toBeDefined();
    expect(await screen.findByText('Taxi')).toBeDefined();
    expect(screen.getAllByText(es.movements.list.pending)).toHaveLength(1);
  });

  it('shows a movement the server refused as failed, not as pending (DISC-001-04c AC-05)', async () => {
    await seedCopy([recent(1, 'Almuerzo')]);
    await queue(taxi(), 'ACCOUNT_ARCHIVED');
    setOnline(false);
    stubApi({});

    renderApp(<MovementsContainer />, { search: 'period=all' });
    await screen.findByText('Almuerzo');

    // The queue is read from IndexedDB a moment after the copy shows, so the row is awaited.
    expect(await screen.findByText('Taxi')).toBeDefined();
    expect(await screen.findByText(es.movements.list.failed)).toBeDefined();
    expect(screen.queryByText(es.movements.list.pending)).toBeNull();
  });

  it('does not mix queued movements into a filtered page (AC-01)', async () => {
    await queue(taxi());
    stubApi(
      routes({
        'GET /movements?limit=100&tag=Viaje': movementPage([recent(4, 'Viaje a Salta')]),
      }),
    );

    renderApp(<MovementsContainer />, { search: 'tag=Viaje' });
    await screen.findByText('Viaje a Salta');

    expect(screen.queryByText('Taxi')).toBeNull();
    expect(screen.queryByText(es.movements.list.pending)).toBeNull();
  });

  it('leaves the list without pending rows and shows no error when the queue cannot be read (invalid input)', async () => {
    const store = await openLocalStore(ANA);
    await store.putItem('queue', { id: TAXI_ID, createdAt: 'not a date', request: { junk: true } });
    store.close();
    stubApi(routes({ [FIRST_PAGE]: movementPage([recent(1, 'Almuerzo')]) }));

    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(await screen.findByText('Almuerzo')).toBeDefined();
    expect(screen.queryByText(es.movements.list.pending)).toBeNull();
    expect(screen.queryByText(es.errors.unexpected)).toBeNull();
  });

  it('loads the list again when a pass has sent movements (FR-04)', async () => {
    const { fetch } = stubApi(routes({ [FIRST_PAGE]: movementPage([recent(1, 'Almuerzo')]) }));
    renderApp(<MovementsContainer />, { search: 'period=all' });
    await screen.findByText('Almuerzo');
    const before = fetch.mock.calls.length;

    window.dispatchEvent(new Event('pesly:sync-finished'));

    await waitFor(() => {
      expect(fetch.mock.calls.length).toBeGreaterThan(before);
    });
  });
});

describe('MovementsContainer: sync states and failed changes (DISC-001-04c)', () => {
  const ANA = '11111111-1111-4111-8111-111111111111';
  const { actions } = es.movements.list;
  const preferences = {
    defaultRateType: 'blue',
    displayCurrency: 'ARS',
    timeZone: TIME_ZONE,
    language: 'es',
  } as const;

  function setOnline(online: boolean): void {
    Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
  }

  const saved = (n: number, note: string) =>
    movement({
      id: uuid(800 + n),
      note,
      occurredAt: new Date(Date.UTC(2026, 9, 1, 12, n)).toISOString(),
    }) as MovementResponse;

  async function seedCopy(movements: MovementResponse[]): Promise<void> {
    const store = await openLocalStore(ANA);
    await saveReferenceData(store, {
      accounts: [account()],
      categories: [
        categoryFixture({ id: COMIDA_ID, kind: 'expense', name: 'Comida', icon: 'utensils' }),
      ],
      tags: [],
      preferences,
      rates: [],
    });
    await store.replaceAll('movements', movements);
    store.close();
  }

  async function withStore<T>(
    work: (store: Awaited<ReturnType<typeof openLocalStore>>) => Promise<T>,
  ) {
    const store = await openLocalStore(ANA);
    try {
      return await work(store);
    } finally {
      store.close();
    }
  }

  function editOf(base: MovementResponse, note: string) {
    return {
      type: 'expense' as const,
      accountId: base.accountId,
      categoryId: COMIDA_ID,
      amount: base.amount,
      occurredAt: base.occurredAt,
      note,
      rate: { source: 'keep' as const },
    };
  }

  const rowOf = (text: string) => screen.getByText(text).closest('li') as HTMLElement;

  /** Opens the list offline and waits until `shown` is on screen (the queue lands after the copy). */
  async function openOffline(movements: MovementResponse[], shown = movements[0]?.note ?? '') {
    await seedCopy(movements);
    setOnline(false);
    const stub = stubApi({});
    renderApp(<MovementsContainer />, { search: 'period=all' });
    await screen.findByText(shown);
    return { ...stub, user: userEvent.setup() };
  }

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    writeSessionPointer({ userId: ANA, emailVerified: true });
    setOnline(true);
  });

  afterEach(() => {
    setOnline(true);
  });

  it('offline, deleting a cached movement after the confirmation queues it, sends nothing and hides the row (AC-01)', async () => {
    const lunch = saved(1, 'Almuerzo');
    const { calls, user } = await openOffline([lunch, saved(2, 'Cena')]);

    await user.click(
      within(openRows(rowOf('Almuerzo'))).getByRole('button', {
        name: `${actions.delete} Almuerzo`,
      }),
    );
    await user.click(screen.getByRole('button', { name: actions.confirmDeleteYes }));

    await waitFor(() => {
      expect(screen.queryByText('Almuerzo')).toBeNull();
    });
    expect(screen.getByText('Cena')).toBeDefined();
    expect(calls).toEqual([]);
    expect(await withStore((store) => loadQueue(store))).toMatchObject([
      { id: lunch.id, operation: 'delete' },
    ]);
  });

  it('online, a network failure of a delete queues it (FR-01)', async () => {
    const lunch = saved(1, 'Almuerzo');
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage([lunch]),
        [`DELETE /movements/${lunch.id}`]: 'network-error',
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    await screen.findByText('Almuerzo');
    const user = userEvent.setup();

    await user.click(
      within(openRows()).getByRole('button', { name: `${actions.delete} Almuerzo` }),
    );
    await user.click(screen.getByRole('button', { name: actions.confirmDeleteYes }));

    await waitFor(async () => {
      expect(await withStore((store) => loadQueue(store))).toMatchObject([
        { id: lunch.id, operation: 'delete' },
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByText('Almuerzo')).toBeNull();
    });
  });

  it('marks the rows that wait or failed, and leaves a synced one plain (AC-02)', async () => {
    const [a, b, c] = [saved(3, 'Uno'), saved(2, 'Dos'), saved(1, 'Tres')];
    await withStore(async (store) => {
      await queueEdit(store, b, editOf(b, 'Dos editado'));
      await queueEdit(store, c, editOf(c, 'Tres editado'));
      await markRejected(store, c.id, 'ACCOUNT_ARCHIVED', 1);
    });
    await openOffline([a, b, c], 'Tres editado');
    await screen.findByText(es.movements.list.failed);

    expect(within(rowOf('Uno')).queryByText(es.movements.list.pending)).toBeNull();
    expect(within(rowOf('Uno')).queryByText(es.movements.list.failed)).toBeNull();
    expect(within(rowOf('Dos editado')).getByText(es.movements.list.pending)).toBeDefined();
    expect(within(rowOf('Tres editado')).getByText(es.movements.list.failed)).toBeDefined();
  });

  it('takes the mark off a pending row when the queue says its change settled (AC-02)', async () => {
    const lunch = saved(1, 'Almuerzo');
    await withStore((store) => queueEdit(store, lunch, editOf(lunch, 'Almuerzo')));
    await openOffline([lunch]);
    await screen.findByText(es.movements.list.pending);

    await withStore((store) => store.deleteItem('queue', lunch.id));
    window.dispatchEvent(new Event(QUEUE_CHANGED_EVENT));

    await waitFor(() => {
      expect(within(rowOf('Almuerzo')).queryByText(es.movements.list.pending)).toBeNull();
    });
  });

  it('shows the reason of a failed change and offers edit, retry and discard (AC-05)', async () => {
    const [a, b] = [saved(2, 'Uno'), saved(1, 'Dos')];
    await withStore(async (store) => {
      await queueEdit(store, a, editOf(a, 'Uno'));
      await markRejected(store, a.id, 'ACCOUNT_ARCHIVED', 1);
      await queueEdit(store, b, editOf(b, 'Dos'));
      await markRejected(store, b.id, 'NOT_FOUND', 1);
    });
    await openOffline([a, b]);
    await screen.findByText(es.movements.sync.deletedElsewhere);

    const first = rowOf('Uno');
    expect(within(first).getByText(es.errors.accountArchived)).toBeDefined();
    expect(
      within(openRows(first)).getByRole('link', { name: `${actions.edit} Uno` }),
    ).toBeDefined();
    expect(within(first).getByRole('button', { name: `${actions.retry} Uno` })).toBeDefined();
    expect(within(first).getByRole('button', { name: `${actions.discard} Uno` })).toBeDefined();
    expect(within(rowOf('Dos')).getByText(es.movements.sync.deletedElsewhere)).toBeDefined();
  });

  it('retry clears the flag and starts a pass; discard drops the change and the saved row shows again (AC-05)', async () => {
    const [a, b] = [saved(2, 'Uno'), saved(1, 'Dos')];
    await withStore(async (store) => {
      await queueEdit(store, a, editOf(a, 'Uno editado'));
      await markRejected(store, a.id, 'ACCOUNT_ARCHIVED', 1);
      await queueEdit(store, b, editOf(b, 'Dos editado'));
      await markRejected(store, b.id, 'ACCOUNT_ARCHIVED', 1);
    });
    const heard = vi.fn();
    window.addEventListener(MOVEMENT_QUEUED_EVENT, heard);
    const { user } = await openOffline([a, b], 'Uno editado');
    await screen.findByText('Dos editado');

    await user.click(
      within(rowOf('Uno editado')).getByRole('button', { name: `${actions.retry} Uno editado` }),
    );
    await waitFor(() => {
      expect(within(rowOf('Uno editado')).getByText(es.movements.list.pending)).toBeDefined();
    });
    expect(heard).toHaveBeenCalledTimes(1);

    await user.click(
      within(rowOf('Dos editado')).getByRole('button', { name: `${actions.discard} Dos editado` }),
    );
    await waitFor(() => {
      expect(screen.getByText('Dos')).toBeDefined();
    });
    window.removeEventListener(MOVEMENT_QUEUED_EVENT, heard);
    expect((await withStore((store) => loadQueue(store))).map((item) => item.id)).toEqual([a.id]);
  });

  it('offers retry and discard on a failed delete, and no edit (AC-05)', async () => {
    const lunch = saved(1, 'Almuerzo');
    await withStore(async (store) => {
      await queueDelete(store, lunch);
      await markRejected(store, lunch.id, 'INTERNAL_RULE', 1);
    });
    await openOffline([lunch]);
    await screen.findByText(es.movements.list.failed);

    const row = rowOf('Almuerzo');
    expect(within(row).getByText(es.movements.list.failed)).toBeDefined();
    expect(within(row).getByRole('button', { name: `${actions.retry} Almuerzo` })).toBeDefined();
    expect(within(row).getByRole('button', { name: `${actions.discard} Almuerzo` })).toBeDefined();
    expect(
      within(openRows(row)).queryByRole('link', { name: `${actions.edit} Almuerzo` }),
    ).toBeNull();
  });

  it('shows the generic message for an unknown rejection code and never the code (invalid input)', async () => {
    const lunch = saved(1, 'Almuerzo');
    await withStore(async (store) => {
      await queueEdit(store, lunch, editOf(lunch, 'Almuerzo'));
      await markRejected(store, lunch.id, 'WEIRD_CODE_X', 1);
    });
    await openOffline([lunch]);

    expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
    expect(screen.queryByText(/WEIRD_CODE_X/)).toBeNull();
  });

  it('keeps the row and shows the delete error when the queued delete cannot be stored (invalid input)', async () => {
    const { user } = await openOffline([saved(1, 'Almuerzo')]);
    localStorage.clear();

    await user.click(
      within(openRows()).getByRole('button', { name: `${actions.delete} Almuerzo` }),
    );
    await user.click(screen.getByRole('button', { name: actions.confirmDeleteYes }));

    expect(await screen.findByText(es.errors.offlineSaveFailed)).toBeDefined();
    expect(screen.getByText('Almuerzo')).toBeDefined();
  });
});

describe('MovementsContainer: balance adjustments (FEAT-012)', () => {
  const adjustment = movement({
    id: uuid(500),
    type: 'adjustment',
    categoryId: null,
    amount: '-50000',
    rate: null,
    rateSource: null,
    rateType: null,
    note: 'Recount',
  });
  const regular = movement({ id: uuid(501), note: 'Almuerzo' });
  const actions = es.movements.list.actions;
  const hideLabel = es.movements.filters.hideAdjustments;

  it('shows the adjustment row without an edit link, and hides adjustments through the control (AC-06, AC-07)', async () => {
    const { calls } = stubApi(
      routes({
        [FIRST_PAGE]: movementPage([adjustment, regular]),
        [`GET /movements?limit=100&hideAdjustments=true`]: movementPage([regular]),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    expect(await screen.findByText('Recount')).toBeDefined();
    expect(
      within(openRows()).queryByRole('link', {
        name: `${actions.edit} ${es.movements.types.adjustment}`,
      }),
    ).toBeNull();
    await user.click(screen.getByLabelText(hideLabel));

    await waitFor(() => {
      expect(screen.queryByText('Recount')).toBeNull();
    });
    expect(screen.getByText('Almuerzo')).toBeDefined();
    expect(calls.map((call) => call.path)).toContain('/movements?limit=100&hideAdjustments=true');
  });

  it('error: a failed delete of an adjustment shows the usual delete error and keeps the row (AC-08)', async () => {
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage([adjustment]),
        [`DELETE /movements/${uuid(500)}`]: { status: 500, body: { code: 'INTERNAL' } },
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    const user = userEvent.setup();

    await screen.findByText('Recount');
    await user.click(
      within(openRows()).getByRole('button', {
        name: `${actions.delete} ${es.movements.types.adjustment}`,
      }),
    );
    expect(screen.getByText(actions.confirmDeleteAdjustment)).toBeDefined();
    await user.click(screen.getByRole('button', { name: actions.confirmDeleteYes }));

    expect(await screen.findByText(es.errors.unexpected)).toBeDefined();
    expect(screen.getByText('Recount')).toBeDefined();
  });
});

describe('MovementsContainer: opens on the current month', () => {
  const ANA = '11111111-1111-4111-8111-111111111111';
  const OCTOBER = 'GET /movements?limit=100&from=2026-10-01&to=2026-10-31';

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    writeSessionPointer({ userId: ANA, emailVerified: true });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-15T15:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows this month when the address asks for nothing, and the whole history on request', async () => {
    stubApi(
      routes({
        [OCTOBER]: movementPage([movement({ note: 'De octubre' })]),
        [FIRST_PAGE]: movementPage([
          movement({ note: 'De octubre' }),
          movement({ id: uuid(501), note: 'De agosto', occurredAt: '2026-08-02T15:30:00.000Z' }),
        ]),
      }),
    );
    const { router } = renderApp(<MovementsContainer />);

    expect(await screen.findByText('De octubre')).toBeDefined();
    expect(screen.queryByText('De agosto')).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: es.movements.summary.periods.all }));

    expect(await screen.findByText('De agosto')).toBeDefined();
    expect(router.replace).toHaveBeenCalledWith('/es/movements?period=all', expect.anything());
  });

  it('keeps the month in view when the other filters are cleared', async () => {
    const { calls } = stubApi(
      routes({
        [OCTOBER]: movementPage([movement({ note: 'De octubre' })]),
        [FIRST_PAGE]: movementPage([movement({ note: 'De octubre' })]),
      }),
    );
    renderApp(<MovementsContainer />, {
      search: 'from=2026-10-01&to=2026-10-31&type=income',
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: es.movements.filters.all }));

    expect(await screen.findByText('De octubre')).toBeDefined();
    expect(filteredCalls(calls).at(-1)).toBe(OCTOBER.slice('GET '.length));
  });

  it('tells a quiet month from an account with no movements at all', async () => {
    stubApi(routes({ [OCTOBER]: movementPage([]), [FIRST_PAGE]: movementPage([movement()]) }));
    const quiet = renderApp(<MovementsContainer />);
    expect(await screen.findByText(es.movements.filters.noMatch)).toBeDefined();
    quiet.unmount();

    stubApi(routes({ [OCTOBER]: movementPage([]), [FIRST_PAGE]: movementPage([]) }));
    renderApp(<MovementsContainer />);
    expect(await screen.findByText(es.movements.list.empty)).toBeDefined();
  });

  it('shows a movement waiting on the device only in the month it belongs to', async () => {
    const store = await openLocalStore(ANA);
    for (const [index, note, day] of [
      [1, 'Taxi de octubre', '2026-10-14'],
      [2, 'Taxi de agosto', '2026-08-14'],
    ] as const) {
      await enqueueMovement(
        store,
        {
          id: uuid(900 + index),
          type: 'expense',
          accountId: CAJA_ID,
          categoryId: COMIDA_ID,
          amount: '250000',
          occurredAt: `${day}T12:00:00.000Z`,
          note,
          rate: { source: 'automatic' },
        },
        new Date(`${day}T12:01:00.000Z`),
      );
    }
    store.close();
    stubApi(routes({ [OCTOBER]: movementPage([movement({ note: 'Servidor' })]) }));
    renderApp(<MovementsContainer />);

    expect(await screen.findByText('Taxi de octubre')).toBeDefined();
    expect(screen.queryByText('Taxi de agosto')).toBeNull();
  });
});

describe('exporting the movements', () => {
  const saved = () => {
    const files: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      files.push(blob as Blob);
      return 'blob:pesly';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    return files;
  };
  const SECOND = `${FIRST_PAGE}&offset=1`;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts every match and saves them all with plain decimal amounts', async () => {
    const files = saved();
    const older = movement({ id: uuid(702), type: 'income', note: '=Cobro', amount: '5' });
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage(
          [movement({ id: uuid(701), note: 'Cena, "bar"', amount: '150050' })],
          2,
        ),
        [SECOND]: movementPage([older], 2),
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });

    expect(
      await screen.findByRole('heading', {
        name: es.movements.list.heading.replace('{count}', '2+'),
      }),
    ).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: es.movements.list.export }));
    await waitFor(() => {
      expect(files).toHaveLength(1);
    });
    const lines = (await files[0]?.text())?.split('\r\n') ?? [];
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain(es.movements.list.exportColumns.amount);
    expect(lines[1]).toContain('"Cena, ""bar""');
    expect(lines[1]).toContain('"-1500.50"');
    // A note that a spreadsheet would run as a formula is kept as text.
    expect(lines[2]).toContain('"\'=Cobro"');
    expect(lines[2]).toContain('"0.05"');
  });

  it('error: says why nothing was saved when a page does not load', async () => {
    const files = saved();
    stubApi(
      routes({
        [FIRST_PAGE]: movementPage([movement({ id: uuid(703), note: 'Cena' })], 2),
        [SECOND]: 'network-error',
      }),
    );
    renderApp(<MovementsContainer />, { search: 'period=all' });
    await userEvent.click(await screen.findByRole('button', { name: es.movements.list.export }));
    expect((await screen.findByRole('alert')).textContent).toContain(es.errors.network);
    expect(files).toHaveLength(0);
  });
});
