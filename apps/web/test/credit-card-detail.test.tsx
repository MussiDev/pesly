// @vitest-environment happy-dom
import type { CreditCardResponse, StatementResponse } from '@pesly/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CreditCardDetailContainer } from '../src/features/credit-cards/containers/credit-card-detail-container';
import { notifySyncFinished } from '../src/lib/sync/sync-events';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { en } = CATALOGS;
const NBSP = String.fromCharCode(0xa0);
/** Testing Library collapses whitespace (the non-breaking space included) in accessible names. */
const label = (template: string, amount: string) =>
  template.replace('{amount}', amount).replace(NBSP, ' ');
const ID = '3f0c1a52-6a43-4e0e-9a33-6f1f2b5d7a10';
const CARD_PATH = `/credit-cards/${ID}`;
const STATEMENTS_PATH = `${CARD_PATH}/statements`;
const PURCHASES_PATH = `${CARD_PATH}/installment-purchases`;
const NO_PURCHASES = {
  status: 200,
  body: { items: [], pendingDebt: { ARS: '0', USD: '0' } },
} as const;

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
  createdAt: '2026-10-06T12:00:00.000Z',
};
const ACCOUNTS_PATH = 'GET /accounts?archived=false&limit=100';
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
} as const;

function statement(overrides: Partial<StatementResponse>): StatementResponse {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    cardId: ID,
    period: '2026-10',
    closingDate: '2026-10-24',
    dueDate: '2026-11-05',
    status: 'open',
    totals: { ARS: '0', USD: '0' },
    installments: [],
    payments: null,
    ...overrides,
  };
}

const OCTOBER = statement({});
const SEPTEMBER = statement({
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  period: '2026-09',
  closingDate: '2026-09-24',
  dueDate: '2026-10-05',
  status: 'closed',
});

const day = (date: string) =>
  new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
const month = (period: string) =>
  new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${period}-01T00:00:00Z`),
  );

const loaded = (statements: StatementResponse[] = [OCTOBER, SEPTEMBER]) => ({
  [`GET ${CARD_PATH}`]: { status: 200, body: card },
  [`GET ${STATEMENTS_PATH}`]: { status: 200, body: { items: statements } },
  [`GET ${PURCHASES_PATH}`]: NO_PURCHASES,
  [ACCOUNTS_PATH]: NO_ACCOUNTS,
});

describe('CreditCardDetailContainer', () => {
  it('shows the statements with locale dates and open or closed badges (AC-04, AC-09)', async () => {
    stubApi(loaded());
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });

    const october = await screen.findByRole('listitem', { name: month('2026-10') });
    expect(within(october).getByText(en.creditCards.detail.open)).toBeDefined();
    expect(
      within(october).getByText(en.creditCards.detail.closes.replace('{date}', day('2026-10-24'))),
    ).toBeDefined();
    expect(
      within(october).getByText(en.creditCards.detail.due.replace('{date}', day('2026-11-05'))),
    ).toBeDefined();
    const september = screen.getByRole('listitem', { name: month('2026-09') });
    expect(within(september).getByText(en.creditCards.detail.closed)).toBeDefined();
  });

  it('shows both totals of a statement with $ 50,000 and US$ 20 in English (AC-05)', async () => {
    stubApi(loaded([statement({ totals: { ARS: '5000000', USD: '2000' } })]));
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });

    const october = await screen.findByRole('listitem', { name: month('2026-10') });
    const ars = within(october).getByLabelText(
      label(en.creditCards.detail.totalArs, `$${NBSP}50,000`),
    );
    expect(ars.textContent).toBe(`$${NBSP}50,000`);
    const usd = within(october).getByLabelText(
      label(en.creditCards.detail.totalUsd, `US$${NBSP}20`),
    );
    expect(usd.textContent).toBe(`US$${NBSP}20`);
  });

  it('shows both totals in Spanish with the Spanish separators (AC-05)', async () => {
    stubApi(loaded([statement({ totals: { ARS: '5000000', USD: '2000' } })]));
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'es' });

    const items = await screen.findAllByRole('listitem');
    const row = items.find((item) => item.textContent.includes('50.000'));
    expect(row).toBeDefined();
    if (!row) return;
    const { es } = CATALOGS;
    expect(
      within(row).getByLabelText(label(es.creditCards.detail.totalArs, `$${NBSP}50.000`))
        .textContent,
    ).toBe(`$${NBSP}50.000`);
    expect(
      within(row).getByLabelText(label(es.creditCards.detail.totalUsd, `US$${NBSP}20`)).textContent,
    ).toBe(`US$${NBSP}20`);
  });

  it('shows zero in both currencies for a statement with no purchases (FR-03)', async () => {
    stubApi(loaded([OCTOBER]));
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });

    const october = await screen.findByRole('listitem', { name: month('2026-10') });
    expect(
      within(october).getByLabelText(label(en.creditCards.detail.totalArs, `$${NBSP}0`))
        .textContent,
    ).toBe(`$${NBSP}0`);
    expect(
      within(october).getByLabelText(label(en.creditCards.detail.totalUsd, `US$${NBSP}0`))
        .textContent,
    ).toBe(`US$${NBSP}0`);
  });

  it('links the card page to the unified purchase screen of the card (FR-01)', async () => {
    stubApi(loaded());
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });

    const link = await screen.findByRole('link', { name: en.creditCards.detail.addPurchase });
    expect(link.getAttribute('href')).toBe(`/en/cards/${ID}/installments/new`);
  });

  it('shows the load-failure state when a statement comes without totals (error path)', async () => {
    const withoutTotals: Omit<StatementResponse, 'totals'> & { totals?: unknown } = { ...OCTOBER };
    delete withoutTotals.totals;
    stubApi({
      [`GET ${CARD_PATH}`]: { status: 200, body: card },
      [`GET ${STATEMENTS_PATH}`]: { status: 200, body: { items: [withoutTotals] } },
      [`GET ${PURCHASES_PATH}`]: NO_PURCHASES,
      [ACCOUNTS_PATH]: NO_ACCOUNTS,
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });

    expect(await screen.findByRole('button', { name: en.app.retry })).toBeDefined();
    expect(screen.queryByRole('listitem', { name: month('2026-10') })).toBeNull();
  });

  it('moves the open statement closing date and shows the saved date (AC-06)', async () => {
    const moved = statement({ closingDate: '2026-10-26' });
    const { calls } = stubApi({
      ...loaded(),
      [`GET ${STATEMENTS_PATH}`]: [
        { status: 200, body: { items: [OCTOBER, SEPTEMBER] } },
        { status: 200, body: { items: [moved, SEPTEMBER] } },
      ],
      [`PATCH ${STATEMENTS_PATH}/${OCTOBER.id}`]: { status: 200, body: moved },
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();

    const october = await screen.findByRole('listitem', { name: month('2026-10') });
    await user.click(within(october).getByRole('button', { name: en.creditCards.detail.edit }));
    const closing = within(october).getByLabelText(en.creditCards.detail.closingDate);
    await user.clear(closing);
    await user.type(closing, '2026-10-26');
    await user.click(within(october).getByRole('button', { name: en.creditCards.detail.save }));

    expect(
      await within(october).findByText(
        en.creditCards.detail.closes.replace('{date}', day('2026-10-26')),
      ),
    ).toBeDefined();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      closingDate: '2026-10-26',
      dueDate: '2026-11-05',
    });
  });

  it('offers no edit on a closed statement and explains a 409 STATEMENT_CLOSED (sad path, AC-07)', async () => {
    stubApi({
      ...loaded(),
      [`PATCH ${STATEMENTS_PATH}/${OCTOBER.id}`]: {
        status: 409,
        body: { code: 'STATEMENT_CLOSED' },
      },
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();

    const september = await screen.findByRole('listitem', { name: month('2026-09') });
    expect(
      within(september).queryByRole('button', { name: en.creditCards.detail.edit }),
    ).toBeNull();
    const october = screen.getByRole('listitem', { name: month('2026-10') });
    await user.click(within(october).getByRole('button', { name: en.creditCards.detail.edit }));
    await user.click(within(october).getByRole('button', { name: en.creditCards.detail.save }));

    expect(await screen.findByText(en.errors.statementClosed)).toBeDefined();
  });

  it('shows the dates message for a 400 on the statement (invalid input)', async () => {
    stubApi({
      ...loaded(),
      [`PATCH ${STATEMENTS_PATH}/${OCTOBER.id}`]: {
        status: 400,
        body: { code: 'VALIDATION_FAILED', fields: ['body.closingDate'] },
      },
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();

    const october = await screen.findByRole('listitem', { name: month('2026-10') });
    await user.click(within(october).getByRole('button', { name: en.creditCards.detail.edit }));
    await user.click(within(october).getByRole('button', { name: en.creditCards.detail.save }));

    expect(await screen.findByText(en.creditCards.detail.datesInvalid)).toBeDefined();
  });

  it('changes the closing day to 20 and loads the statements again (AC-08)', async () => {
    const { calls } = stubApi({
      [`GET ${CARD_PATH}`]: { status: 200, body: card },
      [`GET ${STATEMENTS_PATH}`]: [
        { status: 200, body: { items: [OCTOBER] } },
        { status: 200, body: { items: [statement({ closingDate: '2026-10-20' })] } },
      ],
      [`GET ${PURCHASES_PATH}`]: NO_PURCHASES,
      [ACCOUNTS_PATH]: NO_ACCOUNTS,
      [`PATCH ${CARD_PATH}`]: { status: 200, body: { ...card, closingDay: 20 } },
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();

    const closingDay = await screen.findByLabelText(en.creditCards.form.closingDay);
    await user.clear(closingDay);
    await user.type(closingDay, '20');
    await user.click(screen.getByRole('button', { name: en.creditCards.detail.saveDays }));

    expect(
      await screen.findByText(en.creditCards.detail.closes.replace('{date}', day('2026-10-20'))),
    ).toBeDefined();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ closingDay: 20 });
  });

  describe('reminder days', () => {
    const reminderField = () => screen.findByLabelText(en.creditCards.detail.reminderDays);
    const save = (user: ReturnType<typeof userEvent.setup>) =>
      user.click(screen.getByRole('button', { name: en.creditCards.detail.saveDays }));

    it('shows the saved reminder days and the hint on the card (AC-02)', async () => {
      stubApi(loaded());
      renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });

      expect(await reminderField()).toHaveProperty('value', '3');
      expect(screen.getByText(en.creditCards.detail.reminderDaysHint)).toBeDefined();
    });

    it('shows the field in Spanish (FR-02)', async () => {
      stubApi(loaded());
      renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'es' });

      expect(
        await screen.findByLabelText(CATALOGS.es.creditCards.detail.reminderDays),
      ).toBeDefined();
    });

    it('saving 7 sends only reminderDays and shows 7 afterwards, with no statement reload (AC-02, D5)', async () => {
      const { calls } = stubApi({
        ...loaded(),
        [`PATCH ${CARD_PATH}`]: { status: 200, body: { ...card, reminderDays: 7 } },
      });
      renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
      const user = userEvent.setup();

      const field = await reminderField();
      await user.clear(field);
      await user.type(field, '7');
      await save(user);

      await waitFor(() => {
        expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ reminderDays: 7 });
      });
      await waitFor(() => {
        expect(screen.getByLabelText(en.creditCards.detail.reminderDays)).toHaveProperty(
          'value',
          '7',
        );
      });
      expect(
        calls.filter((c) => c.method === 'GET' && c.path === `${CARD_PATH}/statements`),
      ).toHaveLength(1);
    });

    it('saving without a change sends no request and keeps the form as it was (FR-02)', async () => {
      const { calls } = stubApi(loaded());
      renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
      const user = userEvent.setup();

      await reminderField();
      await save(user);

      expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
      const field = screen.getByLabelText(en.creditCards.detail.reminderDays);
      expect(field).toHaveProperty('value', '3');
      expect(field.getAttribute('aria-invalid')).not.toBe('true');
    });

    it.each(['-1', '31', '2.5', ''])(
      'typing "%s" shows the visible field error and sends no request (sad path, AC-03)',
      async (typed) => {
        const { calls } = stubApi(loaded());
        renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
        const user = userEvent.setup();

        const field = await reminderField();
        await user.clear(field);
        if (typed !== '') await user.type(field, typed);
        await save(user);

        expect(await screen.findByText(en.creditCards.errors.reminderDaysInvalid)).toBeDefined();
        expect(
          screen.getByLabelText(en.creditCards.detail.reminderDays).getAttribute('aria-invalid'),
        ).toBe('true');
        expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
      },
    );

    it('a 400 on a reminder-only save shows the reminder error, not the days conflict (sad path, AC-03)', async () => {
      stubApi({
        ...loaded(),
        [`PATCH ${CARD_PATH}`]: {
          status: 400,
          body: { code: 'VALIDATION_FAILED', fields: ['body.reminderDays'] },
        },
      });
      renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
      const user = userEvent.setup();

      const field = await reminderField();
      await user.clear(field);
      await user.type(field, '7');
      await save(user);

      expect(await screen.findByText(en.creditCards.errors.reminderDaysInvalid)).toBeDefined();
      expect(screen.queryByText(en.creditCards.detail.daysConflict)).toBeNull();
    });

    it('a 404 shows the not-found state (sad path, FR-02)', async () => {
      stubApi({
        ...loaded(),
        [`PATCH ${CARD_PATH}`]: { status: 404, body: { code: 'NOT_FOUND' } },
      });
      renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
      const user = userEvent.setup();

      const field = await reminderField();
      await user.clear(field);
      await user.type(field, '7');
      await save(user);

      expect(await screen.findByText(en.creditCards.detail.notFound)).toBeDefined();
    });

    it('a network failure keeps the typed value and shows the connection message (sad path, FR-02)', async () => {
      stubApi({ ...loaded(), [`PATCH ${CARD_PATH}`]: 'network-error' });
      renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
      const user = userEvent.setup();

      const field = await reminderField();
      await user.clear(field);
      await user.type(field, '7');
      await save(user);

      expect(await screen.findByText(en.errors.network)).toBeDefined();
      expect(screen.getByLabelText(en.creditCards.detail.reminderDays)).toHaveProperty(
        'value',
        '7',
      );
    });
  });

  it('refuses day 0 without sending it (invalid input)', async () => {
    const { calls } = stubApi(loaded());
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();

    const dueDay = await screen.findByLabelText(en.creditCards.form.dueDay);
    await user.clear(dueDay);
    await user.type(dueDay, '0');
    await user.click(screen.getByRole('button', { name: en.creditCards.detail.saveDays }));

    expect(await screen.findByText(en.creditCards.errors.dayInvalid)).toBeDefined();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('deletes the card after confirming and returns to the list (FR-08)', async () => {
    stubApi({ ...loaded(), [`DELETE ${CARD_PATH}`]: { status: 204 } });
    const { router } = renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: en.creditCards.detail.delete }));
    expect(
      screen.getByText(en.creditCards.detail.confirmDelete.replace('{name}', 'Visa')),
    ).toBeDefined();
    await user.click(screen.getByRole('button', { name: en.creditCards.detail.confirm }));

    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/en/cards');
    });
  });

  it('explains a 409 CARD_HAS_MOVEMENTS and keeps the card (sad path, D1)', async () => {
    stubApi({
      ...loaded(),
      [`DELETE ${CARD_PATH}`]: { status: 409, body: { code: 'CARD_HAS_MOVEMENTS' } },
    });
    const { router } = renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: en.creditCards.detail.delete }));
    await user.click(screen.getByRole('button', { name: en.creditCards.detail.confirm }));

    // Next to the button that was pressed, not at the top of a long page.
    const section = screen.getByRole('region', { name: en.creditCards.detail.delete });
    expect(await within(section).findByText(en.errors.cardHasMovements)).toBeDefined();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("shows the not-found state for a card that is not the user's (sad path, AC-10)", async () => {
    stubApi({
      [`GET ${CARD_PATH}`]: { status: 404, body: { code: 'NOT_FOUND' } },
      [`GET ${STATEMENTS_PATH}`]: { status: 404, body: { code: 'NOT_FOUND' } },
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });

    expect(await screen.findByText(en.creditCards.detail.notFound)).toBeDefined();
    expect(
      screen.getByRole('link', { name: en.creditCards.detail.back }).getAttribute('href'),
    ).toBe('/en/cards');
  });

  it('shows the error state with a retry on a failed load (error path)', async () => {
    stubApi({
      [`GET ${CARD_PATH}`]: [
        { status: 500, body: { code: 'INTERNAL' } },
        { status: 200, body: card },
      ],
      [`GET ${STATEMENTS_PATH}`]: { status: 200, body: { items: [OCTOBER] } },
      [`GET ${PURCHASES_PATH}`]: NO_PURCHASES,
      [ACCOUNTS_PATH]: NO_ACCOUNTS,
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });

    await userEvent.setup().click(await screen.findByRole('button', { name: en.app.retry }));

    expect(await screen.findByRole('listitem', { name: month('2026-10') })).toBeDefined();
  });
});

describe('reconciling a card with the bank', () => {
  const d = en.creditCards.detail;
  const r = en.creditCards.restart;
  const unpaid = {
    ...SEPTEMBER,
    totals: { ARS: '900000', USD: '0' },
    payments: {
      ARS: { paid: '0', status: 'unpaid' as const },
      USD: { paid: '0', status: 'paid' as const },
    },
  };
  const contents = {
    expenses: 12,
    installmentPurchases: 1,
    payments: 1,
    adjustments: 0,
    keptGroupExpenses: 2,
  };
  const inPeriod = (text: string) => text.replace('{period}', month('2026-09'));

  it('pays a closed statement from its row or marks it as already paid', async () => {
    const paid = {
      ...unpaid,
      payments: { ...unpaid.payments, ARS: { paid: '900000', status: 'paid' as const } },
    };
    const { calls } = stubApi({
      ...loaded(),
      [`GET ${STATEMENTS_PATH}`]: [
        { status: 200, body: { items: [OCTOBER, unpaid] } },
        { status: 200, body: { items: [OCTOBER, paid] } },
      ],
      [`POST ${STATEMENTS_PATH}/${SEPTEMBER.id}/settle`]: { status: 200, body: paid },
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();

    const pay = await screen.findByRole('link', { name: inPeriod(d.payLabel) });
    expect(pay.getAttribute('href')).toBe(`/en/cards/${ID}/payments/new?statement=${SEPTEMBER.id}`);
    await user.click(screen.getByRole('button', { name: inPeriod(d.settleLabel) }));
    expect(screen.getByText(inPeriod(d.settleConfirm))).toBeDefined();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    await user.click(screen.getByRole('button', { name: d.settleSubmit }));

    await waitFor(() => {
      expect(screen.queryByRole('link', { name: inPeriod(d.payLabel) })).toBeNull();
    });
  });

  it('keeps the statement unpaid and says why when marking it fails (sad path)', async () => {
    stubApi({
      ...loaded([unpaid]),
      [`POST ${STATEMENTS_PATH}/${SEPTEMBER.id}/settle`]: 'network-error',
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: inPeriod(d.settleLabel) }));
    await user.click(screen.getByRole('button', { name: d.cancel }));
    await user.click(screen.getByRole('button', { name: inPeriod(d.settleLabel) }));
    await user.click(screen.getByRole('button', { name: d.settleSubmit }));
    expect(await screen.findByRole('alert')).toBeDefined();
    expect(screen.getByRole('link', { name: inPeriod(d.payLabel) })).toBeDefined();
  });

  it('restarts from the last closed month after showing what goes and what stays', async () => {
    const { calls } = stubApi({
      ...loaded([OCTOBER, unpaid]),
      [`GET ${CARD_PATH}/contents?from=2026-09`]: { status: 200, body: contents },
      [`DELETE ${CARD_PATH}/contents?from=2026-09`]: { status: 204 },
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: r.title }));

    expect(await screen.findByText('12 expenses')).toBeDefined();
    expect(screen.getByText('1 statement payment')).toBeDefined();
    expect(screen.getByText(r.balancesKept)).toBeDefined();
    expect(screen.getByText(/2 expenses shared with groups are kept/)).toBeDefined();
    expect(screen.getByText(inPeriod(r.fromHint))).toBeDefined();
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);

    await user.click(screen.getByRole('button', { name: r.submit }));
    expect(await screen.findByText(r.done)).toBeDefined();
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1);
  });

  it('restarts the whole card only when it is chosen, and says so when there is nothing', async () => {
    const { calls } = stubApi({
      ...loaded([OCTOBER, unpaid]),
      [`GET ${CARD_PATH}/contents?from=2026-09`]: { status: 200, body: contents },
      [`GET ${CARD_PATH}/contents`]: {
        status: 200,
        body: {
          ...contents,
          expenses: 0,
          installmentPurchases: 0,
          payments: 0,
          keptGroupExpenses: 0,
        },
      },
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: r.title }));
    await user.selectOptions(screen.getByLabelText(r.from), r.whole);
    expect(await screen.findByText(r.nothing)).toBeDefined();
    expect(screen.getByText(r.wholeHint)).toBeDefined();
    await user.click(screen.getByRole('button', { name: r.cancel }));
    expect(screen.getByRole('button', { name: r.title })).toBeDefined();
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
  });

  it('cannot restart without a preview, and reports a failed restart (sad path)', async () => {
    stubApi({
      ...loaded([OCTOBER, unpaid]),
      [`GET ${CARD_PATH}/contents?from=2026-09`]: 'network-error',
      [`GET ${CARD_PATH}/contents?from=2026-10`]: { status: 200, body: contents },
      [`DELETE ${CARD_PATH}/contents?from=2026-10`]: 'network-error',
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: r.title }));
    expect(await screen.findByText(r.failed)).toBeDefined();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: r.submit }).disabled).toBe(true);

    await user.selectOptions(screen.getByLabelText(r.from), '2026-10');
    await screen.findByText('12 expenses');
    await user.click(screen.getByRole('button', { name: r.submit }));
    expect(await screen.findByRole('alert')).toBeDefined();
    expect(screen.queryByText(r.done)).toBeNull();
  });

  it('says when a new card has no automatic debit because it could not be saved', async () => {
    stubApi(loaded());
    renderApp(<CreditCardDetailContainer cardId={ID} debitFailed />, { locale: 'en' });
    expect(await screen.findByText(d.debitNotSaved)).toBeDefined();
    expect(screen.getByText(d.debitOff)).toBeDefined();
  });
});

describe('CreditCardDetailContainer total debt', () => {
  const account = (id: string, currency: 'ARS' | 'USD', balance: string) => ({
    id,
    name: `Visa ${currency}`,
    currency,
    type: 'credit_card',
    openingBalance: '0',
    balance,
    includeInAvailable: false,
    archived: false,
    archivedAt: null,
    createdAt: '2026-10-06T12:00:00.000Z',
  });

  it('counts every installment and the card balance in the total debt', async () => {
    stubApi({
      ...loaded(),
      [ACCOUNTS_PATH]: {
        status: 200,
        body: {
          ...NO_ACCOUNTS.body,
          items: [
            account(card.arsAccountId, 'ARS', '-200000'),
            account(card.usdAccountId, 'USD', '0'),
          ],
          total: 2,
          pendingInstallments: { [card.arsAccountId]: '600000' },
        },
      },
    });
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });

    const tile = (await screen.findByText(en.creditCards.detail.totalDebt)).parentElement;

    // 6,000 in installments plus 2,000 in single purchases.
    expect(tile?.textContent).toContain('8,000');
  });
});

describe('undoing a statement payment', () => {
  const d = en.creditCards.detail;
  const u = en.creditCards.detail.undo;
  const inPeriod = (text: string) => text.replace('{period}', month('2026-09'));
  const account = {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Bank',
    type: 'bank_account',
    currency: 'ARS',
    openingBalance: '0',
    balance: '500000',
    includeInAvailable: true,
    archivedAt: null,
    archived: false,
    createdAt: '2026-10-01T12:00:00.000Z',
  };
  const applied = (overrides: Partial<NonNullable<StatementResponse['appliedPayments']>[0]>) => ({
    movementId: '44444444-4444-4444-8444-444444444444',
    kind: 'transfer' as const,
    currency: 'ARS' as const,
    amount: '300000',
    applied: '300000',
    sourceAccountId: account.id,
    sourceAmount: '300000',
    occurredAt: '2026-10-02T15:00:00.000Z',
    alsoCovers: [],
    ...overrides,
  });
  const first = applied({});
  const second = applied({
    movementId: '55555555-5555-4555-8555-555555555555',
    amount: '600000',
    applied: '600000',
    sourceAmount: '600000',
    occurredAt: '2026-10-04T15:00:00.000Z',
  });
  const paidWith = (...payments: ReturnType<typeof applied>[]): StatementResponse => ({
    ...SEPTEMBER,
    totals: { ARS: '900000', USD: '1000' },
    payments: {
      ARS: { paid: '900000', status: 'paid' },
      USD: { paid: '1000', status: 'paid' },
    },
    appliedPayments: payments,
  });
  const unpaid: StatementResponse = {
    ...SEPTEMBER,
    totals: { ARS: '900000', USD: '1000' },
    payments: { ARS: { paid: '0', status: 'unpaid' }, USD: { paid: '0', status: 'unpaid' } },
  };

  const routes = (
    statements: StatementResponse,
    removal: { status: number; body?: unknown } | 'network-error' = { status: 204 },
    after: StatementResponse = unpaid,
    movementId = first.movementId,
  ) => ({
    ...loaded(),
    [`GET ${STATEMENTS_PATH}`]: [
      { status: 200, body: { items: [statements] } },
      { status: 200, body: { items: [after] } },
    ],
    [ACCOUNTS_PATH]: {
      status: 200,
      body: { ...NO_ACCOUNTS.body, items: [account], total: 1 },
    },
    [`DELETE /movements/${movementId}`]: removal,
  });

  const open = async (name = u.ars) => {
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: u.buttonLabel.replace('{action}', name).replace('{period}', month('2026-09')),
      }),
    );
    return user;
  };

  it('says what happens to the money, deletes that movement and offers to pay again', async () => {
    const { calls } = stubApi(routes(paidWith(first)));
    const user = await open();

    expect(screen.getByText(/go back to Bank/)).toBeDefined();
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: u.submit }));

    expect(await screen.findByText(u.done)).toBeDefined();
    expect(screen.getByRole('link', { name: inPeriod(d.payLabel) })).toBeDefined();
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1);
  });

  it('lets the person choose among several payments and deletes only that one', async () => {
    const { calls } = stubApi(
      routes(paidWith(first, second), { status: 204 }, unpaid, second.movementId),
    );
    const user = await open();

    const submit = screen.getByRole<HTMLButtonElement>('button', { name: u.submit });
    expect(submit.disabled).toBe(true);
    await user.click(screen.getByRole('radio', { name: /6,000/ }));
    await user.click(submit);

    await screen.findByText(u.done);
    expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.path)).toEqual([
      `/movements/${second.movementId}`,
    ]);
  });

  it('explains a dollar payment made with pesos that also covers another statement', async () => {
    stubApi(
      routes(
        paidWith(
          applied({
            kind: 'exchange',
            currency: 'USD',
            amount: '1000',
            applied: '1000',
            sourceAmount: '1500000',
            alsoCovers: ['2026-08'],
          }),
        ),
      ),
    );
    await open(u.usd);

    expect(screen.getByText(/15,000.*go back to Bank/)).toBeDefined();
    expect(screen.getByText(new RegExp(month('2026-08')))).toBeDefined();
    const ars = u.buttonLabel.replace('{action}', u.ars).replace('{period}', month('2026-09'));
    expect(screen.queryByRole('button', { name: ars })).toBeNull();
  });

  it('says that no money moves when the statement was only marked as paid', async () => {
    stubApi(
      routes(paidWith(applied({ kind: 'settled', sourceAccountId: null, sourceAmount: null }))),
    );
    await open();

    expect(screen.getByText(/No money moves/)).toBeDefined();
  });

  it('reloads and says so when the payment was already undone elsewhere (404)', async () => {
    stubApi(routes(paidWith(first), { status: 404, body: { code: 'NOT_FOUND' } }));
    const user = await open();

    await user.click(screen.getByRole('button', { name: u.submit }));

    expect(await screen.findByText(u.alreadyUndone)).toBeDefined();
    expect(screen.getByRole('heading', { name: card.name })).toBeDefined();
  });

  it('keeps the payment and says why when there is no connection (sad path)', async () => {
    stubApi(routes(paidWith(first), 'network-error'));
    const user = await open();

    await user.click(screen.getByRole('button', { name: u.submit }));

    expect(await screen.findByRole('alert')).toBeDefined();
    expect(screen.queryByText(u.done)).toBeNull();
  });

  it('offers no undo when the API does not list the payments', async () => {
    const old = { ...paidWith(first), appliedPayments: undefined };
    stubApi(routes(old));
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });

    await screen.findByRole('listitem', { name: month('2026-09') });

    expect(screen.queryByRole('button', { name: new RegExp(u.ars) })).toBeNull();
  });
});

describe('reading the card page again after a change', () => {
  const d = en.creditCards.detail;
  const r = en.creditCards.restart;
  const i = en.creditCards.installments;
  const inPeriod = (text: string) => text.replace('{period}', month('2026-09'));
  const unpaid: StatementResponse = {
    ...SEPTEMBER,
    totals: { ARS: '900000', USD: '0' },
    payments: { ARS: { paid: '0', status: 'unpaid' }, USD: { paid: '0', status: 'paid' } },
  };
  const owing = (balance: string) => ({
    status: 200,
    body: {
      ...NO_ACCOUNTS.body,
      items: [card.arsAccountId, card.usdAccountId].map((id, index) => ({
        id,
        name: `Visa ${String(index)}`,
        currency: index === 0 ? 'ARS' : 'USD',
        type: 'credit_card',
        openingBalance: '0',
        balance: index === 0 ? balance : '0',
        includeInAvailable: false,
        archived: false,
        archivedAt: null,
        createdAt: '2026-10-06T12:00:00.000Z',
      })),
      total: 2,
    },
  });
  /** 9,000 owed on the first read, 1,000 on the next one. */
  const paidDown = { [ACCOUNTS_PATH]: [owing('-900000'), owing('-100000')] };
  const debtShows = (amount: string) =>
    waitFor(() => {
      expect(screen.getByText(d.totalDebt).parentElement?.textContent).toContain(amount);
    });
  const show = () => {
    renderApp(<CreditCardDetailContainer cardId={ID} />, { locale: 'en' });
    return userEvent.setup();
  };

  it('reads the total debt again after marking a statement as paid', async () => {
    stubApi({
      ...loaded([OCTOBER, unpaid]),
      ...paidDown,
      [`POST ${STATEMENTS_PATH}/${SEPTEMBER.id}/settle`]: { status: 200, body: unpaid },
    });
    const user = show();
    await debtShows('9,000');

    await user.click(screen.getByRole('button', { name: inPeriod(d.settleLabel) }));
    await user.click(screen.getByRole('button', { name: d.settleSubmit }));

    await debtShows('1,000');
  });

  it('reads the total debt again after restarting the card', async () => {
    stubApi({
      ...loaded([OCTOBER, unpaid]),
      ...paidDown,
      [`GET ${CARD_PATH}/contents?from=2026-09`]: {
        status: 200,
        body: {
          expenses: 1,
          installmentPurchases: 0,
          payments: 0,
          adjustments: 0,
          keptGroupExpenses: 0,
        },
      },
      [`DELETE ${CARD_PATH}/contents?from=2026-09`]: { status: 204 },
    });
    const user = show();
    await debtShows('9,000');

    await user.click(screen.getByRole('button', { name: r.title }));
    await screen.findByText('1 expense');
    await user.click(screen.getByRole('button', { name: r.submit }));

    await debtShows('1,000');
  });

  it('reads the total debt again after deleting an installment purchase', async () => {
    const purchase = {
      id: '66666666-6666-4666-8666-666666666666',
      cardId: ID,
      categoryId: '77777777-7777-4777-8777-777777777777',
      amount: '800000',
      currency: 'ARS',
      installmentCount: 2,
      purchasedOn: '2026-10-01',
      note: 'Desk',
      createdAt: '2026-10-01T12:00:00.000Z',
      installments: [],
    };
    stubApi({
      ...loaded(),
      ...paidDown,
      [`GET ${PURCHASES_PATH}`]: [
        { status: 200, body: { items: [purchase], pendingDebt: { ARS: '800000', USD: '0' } } },
        NO_PURCHASES,
      ],
      [`DELETE ${PURCHASES_PATH}/${purchase.id}`]: { status: 204 },
    });
    const user = show();
    await debtShows('9,000');

    await user.click(screen.getByRole('button', { name: i.delete }));
    await user.click(screen.getByRole('button', { name: i.confirmDelete }));

    await debtShows('1,000');
    expect(screen.getByText(i.empty)).toBeDefined();
  });

  it('reads every statement again after moving the dates of one', async () => {
    const moved = statement({ closingDate: '2026-10-26' });
    stubApi({
      ...loaded(),
      ...paidDown,
      [`GET ${STATEMENTS_PATH}`]: [
        { status: 200, body: { items: [OCTOBER, SEPTEMBER] } },
        { status: 200, body: { items: [moved, unpaid] } },
      ],
      [`PATCH ${STATEMENTS_PATH}/${OCTOBER.id}`]: { status: 200, body: moved },
    });
    const user = show();

    const october = await screen.findByRole('listitem', { name: month('2026-10') });
    await user.click(within(october).getByRole('button', { name: d.edit }));
    await user.click(within(october).getByRole('button', { name: d.save }));

    expect(await screen.findByRole('link', { name: inPeriod(d.payLabel) })).toBeDefined();
    await debtShows('1,000');
  });

  it('reads again after a queued change is sent, keeping the open form', async () => {
    stubApi({ ...loaded(), ...paidDown });
    const user = show();
    await debtShows('9,000');
    await user.click(screen.getByRole('button', { name: d.edit }));
    const closing = screen.getByLabelText(d.closingDate);
    await user.clear(closing);
    await user.type(closing, '2026-10-27');

    act(() => {
      notifySyncFinished();
    });

    // No loading state in between: the page and the typed date stay.
    expect(screen.getByLabelText(d.closingDate)).toBe(closing);
    await debtShows('1,000');
    expect(screen.getByLabelText<HTMLInputElement>(d.closingDate).value).toBe('2026-10-27');
  });

  it('keeps the page and says so when reading it again fails (sad path)', async () => {
    stubApi({ ...loaded(), [ACCOUNTS_PATH]: [owing('-900000'), 'network-error'] });
    show();
    await debtShows('9,000');

    act(() => {
      notifySyncFinished();
    });

    expect(await screen.findByText(d.refreshFailed)).toBeDefined();
    await debtShows('9,000');
  });
});
