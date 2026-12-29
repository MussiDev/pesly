// @vitest-environment happy-dom
import type { AccountResponse, CreditCardResponse, StatementResponse } from '@pesly/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreditCardDetailContainer } from '../src/features/credit-cards/containers/credit-card-detail-container';
import { StatementPaymentContainer } from '../src/features/credit-cards/containers/statement-payment-container';
import { CATALOGS, renderApp, stubApi, type ApiCall } from './support/render-app';
import { pickSegment } from './support/segmented';

const { es, en } = CATALOGS;

/** 12:30 in Buenos Aires (UTC-3). */
const NOW = '2026-10-02T15:30:00.000Z';
const ID = '3f0c1a52-6a43-4e0e-9a33-6f1f2b5d7a10';
const CARD_PATH = `/credit-cards/${ID}`;
const CARD = `GET ${CARD_PATH}`;
const PROFILE = 'GET /profile';
const ACCOUNTS = 'GET /accounts?archived=false&limit=100';
const POST = `POST ${CARD_PATH}/payments`;
const STATEMENTS = `GET ${CARD_PATH}/statements`;
const BANK_ID = '00000000-0000-4000-8000-000000000031';
const USD_BANK_ID = '00000000-0000-4000-8000-000000000032';
/** Testing Library collapses whitespace (the non-breaking space included) in text matches. */
const NBSP = ' ';

const card: CreditCardResponse = {
  id: ID,
  name: 'Visa',
  closingDay: 24,
  dueDay: 5,
  arsAccountId: '11111111-1111-4111-8111-111111111111',
  usdAccountId: '22222222-2222-4222-8222-222222222222',
  debitArsAccountId: null,
  debitUsdAccountId: null,
  reminderDays: 3,
  createdAt: '2026-10-01T12:00:00.000Z',
};

function account(overrides: Partial<AccountResponse>): AccountResponse {
  return {
    id: BANK_ID,
    name: 'Banco',
    type: 'bank_account',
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

function formRoutes(overrides: Record<string, Parameters<typeof stubApi>[0][string]> = {}) {
  return {
    [CARD]: { status: 200, body: card },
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
          timeZone: 'America/Argentina/Buenos_Aires',
          language: 'es',
        },
      },
    },
    [ACCOUNTS]: accountPage([
      account({ id: BANK_ID, name: 'Banco' }),
      account({ id: USD_BANK_ID, name: 'Banco dólares', currency: 'USD' }),
      account({ id: card.arsAccountId, name: 'Visa ARS', type: 'credit_card' }),
      account({ id: '44444444-4444-4444-8444-444444444444', name: 'Vieja', archived: true }),
    ]),
    [STATEMENTS]: { status: 200, body: { items: [] } },
    [POST]: {
      status: 201,
      body: {
        movementId: '5a1d2c34-1e5f-4a67-8b90-0c1d2e3f4a5b',
        sourceAccountId: BANK_ID,
        accountId: card.arsAccountId,
        currency: 'ARS',
        amount: '6000000',
        exchange: null,
        occurredAt: NOW,
      },
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
});

const posts = (calls: ApiCall[]) => calls.filter((call) => call.method === 'POST');
const t = es.creditCards.payments;

async function open(answers = formRoutes(), locale: 'es' | 'en' = 'es') {
  const stub = stubApi(answers);
  const view = renderApp(<StatementPaymentContainer cardId={ID} />, { locale });
  await screen.findByLabelText(CATALOGS[locale].creditCards.payments.fields.amount);
  return { ...stub, ...view };
}

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const submit = () => screen.getByRole('button', { name: t.submit });

describe('StatementPaymentContainer', () => {
  it('posts $ 60.000 from the bank account and returns to the card page (AC-01)', async () => {
    const { calls, router } = await open();
    const user = userEvent.setup();
    await user.selectOptions(field(t.fields.sourceAccount), BANK_ID);
    await user.type(field(t.fields.amount), '60000');
    await user.click(submit());

    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith(`/es/cards/${ID}`);
    });
    expect(posts(calls)).toEqual([
      {
        method: 'POST',
        path: `${CARD_PATH}/payments`,
        body: {
          currency: 'ARS',
          sourceAccountId: BANK_ID,
          amount: '6000000',
          occurredAt: NOW,
        },
      },
    ]);
  });

  it('offers only ARS accounts for an ARS payment and every open account for a USD one, never the card own (AC-02)', async () => {
    await open();

    expect(screen.getByRole('option', { name: 'Banco' })).toBeDefined();
    expect(screen.queryByRole('option', { name: 'Banco dólares' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Visa ARS' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Vieja' })).toBeNull();
    await pickSegment(t.fields.currency, 'USD');
    expect(screen.getByRole('option', { name: 'Banco dólares' })).toBeDefined();
    expect(screen.getByRole('option', { name: 'Banco' })).toBeDefined();
    expect(screen.queryByRole('option', { name: 'Vieja' })).toBeNull();
  });

  it('pays USD from a USD account as today, without the pesos field', async () => {
    const { calls } = await open();
    const user = userEvent.setup();
    await pickSegment(t.fields.currency, 'USD');
    await user.selectOptions(field(t.fields.sourceAccount), USD_BANK_ID);
    expect(screen.queryByLabelText(t.fields.pesosAmount)).toBeNull();
    await user.type(field(t.fields.amount), '59,59');
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toEqual({
      currency: 'USD',
      sourceAccountId: USD_BANK_ID,
      amount: '5959',
      occurredAt: NOW,
    });
  });

  it('shows the pesos field and the derived rate for a USD payment from an ARS account and sends the pesos', async () => {
    const { calls } = await open();
    const user = userEvent.setup();
    await pickSegment(t.fields.currency, 'USD');
    await user.selectOptions(field(t.fields.sourceAccount), BANK_ID);
    await user.type(field(t.fields.amount), '59,59');
    await user.type(field(t.fields.pesosAmount), '91.470,65');

    expect((await screen.findByRole('status')).textContent).toBe(
      es.movements.exchange.impliedRate.replace('{rate}', '1535,0000'),
    );
    await user.click(submit());

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    expect(posts(calls)[0]?.body).toEqual({
      currency: 'USD',
      sourceAccountId: BANK_ID,
      amount: '5959',
      pesosAmount: '9147065',
      occurredAt: NOW,
    });
  });

  it('asks for the pesos when an ARS account pays USD and sends nothing without them (invalid input)', async () => {
    const { calls } = await open();
    const user = userEvent.setup();
    await pickSegment(t.fields.currency, 'USD');
    await user.selectOptions(field(t.fields.sourceAccount), BANK_ID);
    await user.type(field(t.fields.amount), '59,59');
    await user.click(submit());

    expect(await screen.findByText(es.movements.errors.amountInvalid)).toBeDefined();
    expect(posts(calls)).toEqual([]);
  });

  it('shows the API mismatch message as an alert and keeps the typed values (AC-02)', async () => {
    await open(
      formRoutes({ [POST]: { status: 400, body: { code: 'MOVEMENT_CURRENCY_MISMATCH' } } }),
    );
    const user = userEvent.setup();
    await user.selectOptions(field(t.fields.sourceAccount), BANK_ID);
    await user.type(field(t.fields.amount), '60000');
    await user.click(submit());

    expect((await screen.findByRole('alert')).textContent).toBe(es.errors.movementCurrencyMismatch);
    expect(field(t.fields.amount).value).toBe('60.000');
  });

  it('shows the field message for an empty amount and a missing account and sends nothing (invalid input)', async () => {
    const { calls } = await open();
    const user = userEvent.setup();
    await user.click(submit());

    expect(await screen.findByText(es.movements.errors.accountRequired)).toBeDefined();
    expect(screen.getByText(es.movements.errors.amountInvalid)).toBeDefined();
    expect(posts(calls)).toEqual([]);
  });

  it('shows the not-found state when the card answers 404 or the save answers 404 (sad path)', async () => {
    stubApi(formRoutes({ [CARD]: { status: 404, body: { code: 'NOT_FOUND' } } }));
    const first = renderApp(<StatementPaymentContainer cardId={ID} />);
    expect(await screen.findByText(t.notFound)).toBeDefined();
    first.unmount();

    await open(formRoutes({ [POST]: { status: 404, body: { code: 'NOT_FOUND' } } }));
    const user = userEvent.setup();
    await user.selectOptions(field(t.fields.sourceAccount), BANK_ID);
    await user.type(field(t.fields.amount), '1000');
    await user.click(submit());
    expect(await screen.findByText(t.notFound)).toBeDefined();
  });

  it('shows the connection-needed message and keeps the values on a network failure (sad path)', async () => {
    await open(formRoutes({ [POST]: 'network-error' }));
    const user = userEvent.setup();
    await user.selectOptions(field(t.fields.sourceAccount), BANK_ID);
    await user.type(field(t.fields.amount), '1000');
    await user.click(submit());

    expect((await screen.findByRole('alert')).textContent).toBe(t.connectionNeeded);
    expect(field(t.fields.amount).value).toBe('1.000');
  });

  it('shows the write limit with the Retry-After seconds (sad path)', async () => {
    await open(
      formRoutes({
        [POST]: { status: 429, body: { code: 'RATE_LIMITED' }, headers: { 'Retry-After': '42' } },
      }),
    );
    const user = userEvent.setup();
    await user.selectOptions(field(t.fields.sourceAccount), BANK_ID);
    await user.type(field(t.fields.amount), '1000');
    await user.click(submit());

    expect((await screen.findByRole('alert')).textContent).toBe(
      es.movements.errors.rateLimited.replace('{seconds}', '42'),
    );
  });

  /** The `Idempotency-Key` of every payment sent, in order. */
  const keys = (fetch: Awaited<ReturnType<typeof open>>['fetch']) =>
    fetch.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([, init]) => new Headers(init?.headers).get('Idempotency-Key'));

  async function sendAmounts(amounts: string[], fetch: Awaited<ReturnType<typeof open>>['fetch']) {
    const user = userEvent.setup();
    await user.selectOptions(field(t.fields.sourceAccount), BANK_ID);
    for (const [index, amount] of amounts.entries()) {
      await user.clear(field(t.fields.amount));
      await user.type(field(t.fields.amount), amount);
      await user.click(submit());
      await waitFor(() => {
        expect(keys(fetch)).toHaveLength(index + 1);
        expect((submit() as HTMLButtonElement).disabled).toBe(false);
      });
    }
    return keys(fetch);
  }

  it('keeps the identifier when the same payment is retried after a lost response or a 500', async () => {
    const { fetch } = await open(
      formRoutes({
        [POST]: ['network-error', { status: 500, body: { code: 'INTERNAL' } }, 'network-error'],
      }),
    );

    const [first, second, third] = await sendAmounts(['1000', '1000', '1000'], fetch);

    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect([second, third]).toEqual([first, first]);
  });

  it('takes a new identifier when the data changes and the earlier one when it changes back', async () => {
    const { fetch } = await open(formRoutes({ [POST]: 'network-error' }));

    const [first, changed, back] = await sendAmounts(['1000', '2000', '1000'], fetch);

    expect(changed).not.toBe(first);
    expect(back).toBe(first);
  });

  it('takes a new identifier for the same payment on a screen opened again', async () => {
    const routes = formRoutes({ [POST]: 'network-error' });
    const before = await open(routes);
    const [first] = await sendAmounts(['1000'], before.fetch);
    before.unmount();

    const after = await open(routes);
    const [second] = await sendAmounts(['1000'], after.fetch);

    expect(second).not.toBe(first);
  });

  it('says the payment was already recorded when the identifier holds other data', async () => {
    const { fetch } = await open(
      formRoutes({ [POST]: { status: 409, body: { code: 'PAYMENT_ID_REUSED' } } }),
    );

    await sendAmounts(['1000'], fetch);

    expect((await screen.findByRole('alert')).textContent).toBe(es.errors.paymentIdReused);
  });

  it('renders in English too', async () => {
    await open(formRoutes(), 'en');
    expect(screen.getByRole('button', { name: en.creditCards.payments.submit })).toBeDefined();
  });
});

const PURCHASES = `GET ${CARD_PATH}/installment-purchases`;

function statement(overrides: Partial<StatementResponse>): StatementResponse {
  return {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    cardId: ID,
    period: '2026-09',
    closingDate: '2026-09-24',
    dueDate: '2026-10-05',
    status: 'closed',
    totals: { ARS: '6000000', USD: '0' },
    installments: [],
    payments: null,
    ...overrides,
  };
}

const NO_ACCOUNTS = {
  status: 200,
  body: {
    items: [],
    availableTotals: { ARS: '0', USD: '0' },
    netWorthTotals: { ARS: '0', USD: '0' },
    debtTotals: { ARS: '0', USD: '0' },
    creditCardCount: 0,
    total: 0,
    limit: 100,
    offset: 0,
  },
};

async function showStatement(item: StatementResponse, locale: 'es' | 'en') {
  stubApi({
    [CARD]: { status: 200, body: card },
    [ACCOUNTS]: NO_ACCOUNTS,
    [STATEMENTS]: { status: 200, body: { items: [item] } },
    [PURCHASES]: { status: 200, body: { items: [], pendingDebt: { ARS: '0', USD: '0' } } },
  });
  renderApp(<CreditCardDetailContainer cardId={ID} />, { locale });
  return screen.findByRole('listitem', { name: /2026|septiembre|September/i });
}

describe('statements with payments', () => {
  const none = { paid: '0', status: 'paid' as const };

  it('shows a closed statement of $ 60,000 with 60,000.00 paid as paid, in both languages (AC-03)', async () => {
    const paid = statement({
      payments: { ARS: { paid: '6000000', status: 'paid' }, USD: none },
    });
    const row = await showStatement(paid, 'en');
    expect(
      within(row).getByText(
        en.creditCards.detail.paymentLine
          .replace('{currency}', 'ARS')
          .replace('{status}', en.creditCards.detail.paymentStatus.paid)
          .replace('{amount}', `$${NBSP}60,000`),
      ),
    ).toBeDefined();
  });

  it('shows it in Spanish as pagado (AC-03)', async () => {
    const paid = statement({
      payments: { ARS: { paid: '6000000', status: 'paid' }, USD: none },
    });
    const row = await showStatement(paid, 'es');
    expect(
      within(row).getByText(
        es.creditCards.detail.paymentLine
          .replace('{currency}', 'ARS')
          .replace('{status}', es.creditCards.detail.paymentStatus.paid)
          .replace('{amount}', `$${NBSP}60.000`),
      ),
    ).toBeDefined();
  });

  it('shows a closed statement of $ 60,000 with 20,000.00 paid as partially paid (AC-04)', async () => {
    const partial = statement({
      payments: { ARS: { paid: '2000000', status: 'partially_paid' }, USD: none },
    });
    const row = await showStatement(partial, 'en');
    expect(
      within(row).getByText(
        en.creditCards.detail.paymentLine
          .replace('{currency}', 'ARS')
          .replace('{status}', en.creditCards.detail.paymentStatus.partially_paid)
          .replace('{amount}', `$${NBSP}20,000`),
      ),
    ).toBeDefined();
  });

  it('shows unpaid, shows nothing for an open statement and hides a currency with nothing to pay', async () => {
    const unpaid = statement({
      payments: { ARS: { paid: '0', status: 'unpaid' }, USD: none },
    });
    const row = await showStatement(unpaid, 'en');
    expect(row.textContent).toContain(en.creditCards.detail.paymentStatus.unpaid);
    expect(row.textContent).not.toContain('USD:');
  });

  it('shows no payment line for an open statement', async () => {
    const open = statement({ status: 'open', payments: null });
    const row = await showStatement(open, 'en');
    expect(row.textContent).not.toContain(en.creditCards.detail.paymentStatus.unpaid);
    expect(row.textContent).not.toContain(en.creditCards.detail.paymentStatus.paid);
  });

  it('links the card page to the payment screen', async () => {
    await showStatement(statement({}), 'en');
    const link = screen.getByRole('link', { name: en.creditCards.detail.payStatement });
    expect(link.getAttribute('href')).toBe(`/en/cards/${ID}/payments/new`);
  });
});

describe('the statement a payment pays', () => {
  const statement = (id: string, period: string, paid: string): StatementResponse => ({
    id,
    cardId: ID,
    period,
    closingDate: `${period}-24`,
    dueDate: `${period}-28`,
    status: 'closed',
    totals: { ARS: '1000000', USD: '0' },
    installments: [],
    payments: {
      ARS: { paid, status: paid === '0' ? 'unpaid' : 'paid' },
      USD: { paid: '0', status: 'paid' },
    },
  });
  const AUGUST = uuidOf('8');
  const SEPTEMBER = uuidOf('9');
  const withStatements = formRoutes({
    [STATEMENTS]: {
      status: 200,
      body: {
        items: [
          statement(SEPTEMBER, '2026-09', '0'),
          statement(AUGUST, '2026-08', '0'),
          statement(uuidOf('7'), '2026-07', '1000000'),
        ],
      },
    },
  });

  it('offers the unpaid ones, oldest first, and sends the one it was opened for', async () => {
    const { calls } = stubApi(withStatements);
    renderApp(<StatementPaymentContainer cardId={ID} statementId={SEPTEMBER} />);
    const select = await screen.findByLabelText<HTMLSelectElement>(
      es.creditCards.payments.fields.statement,
    );
    expect([...select.options].map((option) => option.value)).toEqual([AUGUST, SEPTEMBER, '']);
    expect(select.value).toBe(SEPTEMBER);

    const user = userEvent.setup();
    await user.selectOptions(
      screen.getByLabelText(es.creditCards.payments.fields.sourceAccount),
      BANK_ID,
    );
    await user.type(screen.getByLabelText(es.creditCards.payments.fields.amount), '10000');
    await user.click(screen.getByRole('button', { name: es.creditCards.payments.submit }));
    await waitFor(() => {
      expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({
        statementId: SEPTEMBER,
      });
    });
  });

  it('starts on the oldest unpaid one when it was opened for none', async () => {
    stubApi(withStatements);
    renderApp(<StatementPaymentContainer cardId={ID} />);
    const select = await screen.findByLabelText<HTMLSelectElement>(
      es.creditCards.payments.fields.statement,
    );
    expect(select.value).toBe(AUGUST);
  });
});

function uuidOf(digit: string): string {
  return `${digit.repeat(8)}-${digit.repeat(4)}-4${digit.repeat(3)}-8${digit.repeat(3)}-${digit.repeat(12)}`;
}
