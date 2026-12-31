// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MovementsContainer } from '../src/features/movements/containers/movements-container';
import { category, uuid } from './support/category-fixtures';
import { CATALOGS, renderApp, stubApi, type ApiCall } from './support/render-app';

const { es, en } = CATALOGS;

const CARD_ACCOUNT = uuid(1);
const FOOD = uuid(11);
const CARD = uuid(21);
const PURCHASE = uuid(31);
const REFUND = uuid(41);
const PAYMENT = uuid(42);
const DAY = '2026-10-02';

const movement = (overrides: Record<string, unknown>) => ({
  id: uuid(99),
  type: 'expense',
  accountId: CARD_ACCOUNT,
  categoryId: FOOD,
  destinationAccountId: null,
  amount: '3000000',
  destinationAmount: null,
  occurredAt: `${DAY}T15:00:00.000Z`,
  note: null,
  rate: '10000000',
  rateSource: 'manual',
  rateType: 'blue',
  createdAt: `${DAY}T15:00:00.000Z`,
  tags: [],
  ...overrides,
});

const purchase = {
  id: PURCHASE,
  cardId: CARD,
  cardName: 'Visa',
  categoryId: FOOD,
  currency: 'ARS',
  amount: '12000000',
  installmentCount: 6,
  purchasedOn: DAY,
  note: null,
};

const items = (body: Record<string, unknown>) => ({
  status: 200,
  body: { items: [], total: 0, limit: 100, offset: 0, groupLinks: {}, ...body },
});

const page = (list: unknown[]) => ({
  status: 200,
  body: { items: list, total: list.length, limit: 100, offset: 0 },
});

function render(list: Record<string, unknown>, locale: 'es' | 'en' = 'es', search = 'period=all') {
  const calls: ApiCall[] = [];
  const stub = stubApi({
    'GET /profile': {
      status: 200,
      body: {
        displayName: 'Ana',
        email: 'ana@example.com',
        twoFactorEnabled: false,
        deletionReauth: 'password',
        preferences: {
          defaultRateType: 'blue',
          displayCurrency: 'ARS',
          timeZone: 'America/Argentina/Buenos_Aires',
          language: locale,
        },
      },
    },
    'GET /accounts?archived=false&limit=100': {
      status: 200,
      body: {
        items: [
          {
            id: CARD_ACCOUNT,
            name: 'Visa ARS',
            type: 'cash',
            currency: 'ARS',
            openingBalance: '0',
            balance: '0',
            includeInAvailable: true,
            archived: false,
            archivedAt: null,
            createdAt: `${DAY}T00:00:00.000Z`,
          },
        ],
        availableTotals: { ARS: '0', USD: '0' },
        netWorthTotals: { ARS: '0', USD: '0' },
        debtTotals: { ARS: '0', USD: '0' },
        creditCardCount: 1,
        total: 1,
        limit: 100,
        offset: 0,
      },
    },
    'GET /accounts?archived=true&limit=100': {
      status: 200,
      body: {
        items: [],
        availableTotals: { ARS: '0', USD: '0' },
        netWorthTotals: { ARS: '0', USD: '0' },
        debtTotals: { ARS: '0', USD: '0' },
        creditCardCount: 1,
        total: 0,
        limit: 100,
        offset: 0,
      },
    },
    'GET /categories?archived=false&limit=100': page([
      category({ id: FOOD, kind: 'expense', name: 'Comida' }),
    ]),
    'GET /categories?archived=true&limit=100': page([]),
    'GET /movements?limit=100': items(list),
    [`GET /movements?limit=100&accountId=${CARD_ACCOUNT}`]: items(list),
    'GET /movements/summary': { status: 200, body: { rows: [] } },
    [`GET /movements/summary?accountId=${CARD_ACCOUNT}`]: { status: 200, body: { rows: [] } },
    'GET /groups?limit=100': { status: 200, body: { items: [], total: 0, limit: 100, offset: 0 } },
  });
  const app = renderApp(<MovementsContainer />, { locale, search });
  return { ...app, stub, calls };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('installment purchases in the movement list (P-08)', () => {
  it.each([
    ['es', es, 'Compra en 6 cuotas'],
    ['en', en, 'Purchase in 6 installments'],
  ] as const)(
    'shows a purchase as a row that opens it on its card (%s)',
    async (locale, catalog, label) => {
      render({ installmentPurchases: [purchase] }, locale);

      const link = await screen.findByRole('link', { name: /Visa/ });
      expect(link.getAttribute('href')).toContain(`/cards/${CARD}#purchase-${PURCHASE}`);
      expect(link.textContent).toContain('Comida');
      expect(link.textContent).toContain(label);
      expect(link.textContent).toMatch(/120[.,]000/);
      expect(screen.queryByText(catalog.movements.list.empty)).toBeNull();
    },
  );

  it('asks the API for them', async () => {
    const { stub } = render({ installmentPurchases: [purchase] });
    await screen.findByRole('link', { name: /Visa/ });

    const urls = stub.fetch.mock.calls.map(([url]) => url);
    expect(urls.some((url) => /\/movements\?.*withCardPurchases=true/.test(url))).toBe(true);
    expect(urls.some((url) => /summary.*withCardPurchases/.test(url))).toBe(false);
  });

  it('finds a purchase with the search box', async () => {
    const user = userEvent.setup();
    render({ installmentPurchases: [purchase] });
    await screen.findByRole('link', { name: /Visa/ });

    await user.type(screen.getByRole('searchbox'), 'cuotas');
    expect(screen.getByRole('link', { name: /Visa/ })).toBeTruthy();
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.queryByRole('link', { name: /Visa/ })).toBeNull();
  });

  it('adds it to the figure of its day', async () => {
    render({ items: [movement({})], total: 1, installmentPurchases: [purchase] });

    const heading = await screen.findByRole('heading', { level: 3, name: /2 de octubre/i });
    expect(heading.parentElement?.textContent).toMatch(/150[.,]000/);
  });

  it('gives a card refund back in the figure of its day', async () => {
    render({
      items: [
        movement({}),
        movement({ id: REFUND, type: 'adjustment', categoryId: null, amount: '500000' }),
      ],
      total: 2,
      cardRefundIds: [REFUND],
    });

    const heading = await screen.findByRole('heading', { level: 3, name: /2 de octubre/i });
    expect(heading.parentElement?.textContent).toMatch(/25[.,]000/);
  });

  it('keeps the list of an API of the previous release, with no purchases', async () => {
    render({ items: [movement({})], total: 1 });

    expect(await screen.findByRole('heading', { level: 3 })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Visa\b.*cuotas/ })).toBeNull();
  });

  it('names a card refund and says it lowers what was spent', async () => {
    render({
      items: [movement({ id: REFUND, type: 'adjustment', categoryId: null, amount: '1500000' })],
      total: 1,
      cardRefundIds: [REFUND],
    });

    expect(await screen.findByText(es.movements.list.cardRefund)).toBeTruthy();
    expect(screen.getByText(es.movements.list.lowersSpent)).toBeTruthy();
  });

  it.each([
    ['', 'onlyShare'],
    [`accountId=${CARD_ACCOUNT}`, 'notInTotal'],
  ] as const)('says how a group payment counts in the total (%s)', async (query, key) => {
    render(
      {
        items: [movement({ id: PAYMENT })],
        total: 1,
        groupLinks: { [PAYMENT]: { groupId: uuid(51), expenseId: uuid(52), adopted: false } },
      },
      'es',
      query === '' ? 'period=all' : query,
    );

    const row = (await screen.findByText(es.movements.list[key])).closest('li');
    expect(within(row as HTMLElement).getByText(es.movements.list.inGroupUnknown)).toBeTruthy();
  });
});
