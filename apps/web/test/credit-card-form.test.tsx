// @vitest-environment happy-dom
import type { CreditCardResponse } from '@pesly/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CreateCreditCardContainer } from '../src/features/credit-cards/containers/create-credit-card-container';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { en, es } = CATALOGS;

const created: CreditCardResponse = {
  id: '3f0c1a52-6a43-4e0e-9a33-6f1f2b5d7a10',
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

async function fillAndSubmit(reminder?: string) {
  const user = userEvent.setup();
  const form = en.creditCards.form;
  await user.type(screen.getByLabelText(form.name), 'Visa');
  await user.type(screen.getByLabelText(form.closingDay), '24');
  await user.type(screen.getByLabelText(form.dueDay), '5');
  if (reminder !== undefined) {
    const field = screen.getByLabelText(form.reminderDays);
    await user.clear(field);
    if (reminder !== '') await user.type(field, reminder);
  }
  await user.click(screen.getByRole('button', { name: form.submit }));
}

describe('CreditCardForm reminder days', () => {
  it('starts the reminder days at 3 and shows the hint (AC-02)', () => {
    stubApi({});
    renderApp(<CreateCreditCardContainer />, { locale: 'en' });

    expect(screen.getByLabelText(en.creditCards.form.reminderDays)).toHaveProperty('value', '3');
    expect(screen.getByText(en.creditCards.form.reminderDaysHint)).toBeDefined();
  });

  it('sends the default 3 when the field is left alone (AC-02)', async () => {
    const { calls } = stubApi({ 'POST /credit-cards': { status: 201, body: created } });
    renderApp(<CreateCreditCardContainer />, { locale: 'en' });

    await fillAndSubmit();

    await waitFor(() => {
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        name: 'Visa',
        closingDay: 24,
        dueDay: 5,
        reminderDays: 3,
      });
    });
  });

  it('typing 7 sends reminderDays 7 with the card (AC-02)', async () => {
    const { calls } = stubApi({
      'POST /credit-cards': { status: 201, body: { ...created, reminderDays: 7 } },
    });
    renderApp(<CreateCreditCardContainer />, { locale: 'en' });

    await fillAndSubmit('7');

    await waitFor(() => {
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        name: 'Visa',
        closingDay: 24,
        dueDay: 5,
        reminderDays: 7,
      });
    });
  });

  it('an empty field means the default 3 on create (AC-02)', async () => {
    const { calls } = stubApi({ 'POST /credit-cards': { status: 201, body: created } });
    renderApp(<CreateCreditCardContainer />, { locale: 'en' });

    await fillAndSubmit('');

    await waitFor(() => {
      expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ reminderDays: 3 });
    });
  });

  it.each(['-1', '31', '2.5'])(
    'typing %s shows the visible field error and sends no request (sad path, AC-03)',
    async (typed) => {
      const { calls } = stubApi({});
      renderApp(<CreateCreditCardContainer />, { locale: 'en' });

      await fillAndSubmit(typed);

      const message = await screen.findByText(en.creditCards.errors.reminderDaysInvalid);
      expect(message.textContent).toBe(en.creditCards.errors.reminderDaysInvalid);
      expect(
        screen.getByLabelText(en.creditCards.form.reminderDays).getAttribute('aria-invalid'),
      ).toBe('true');
      expect(calls.filter((call) => call.method !== 'GET')).toHaveLength(0);
    },
  );

  it('renders the field label and hint in Spanish (FR-02)', () => {
    stubApi({});
    renderApp(<CreateCreditCardContainer />, { locale: 'es' });

    expect(screen.getByLabelText(es.creditCards.form.reminderDays)).toBeDefined();
    expect(screen.getByText(es.creditCards.form.reminderDaysHint)).toBeDefined();
  });
});

describe('automatic debit of a new card', () => {
  const BANK = '33333333-3333-4333-8333-333333333333';
  const accounts = {
    status: 200,
    body: {
      items: [
        {
          id: BANK,
          name: 'Banco',
          type: 'bank_account',
          currency: 'ARS',
          openingBalance: '0',
          balance: '0',
          includeInAvailable: true,
          archived: false,
          archivedAt: null,
          createdAt: '2026-10-01T00:00:00.000Z',
        },
      ],
      availableTotals: { ARS: '0', USD: '0' },
      netWorthTotals: { ARS: '0', USD: '0' },
      debtTotals: { ARS: '0', USD: '0' },
      creditCardCount: 0,
      total: 1,
      limit: 100,
      offset: 0,
    },
  };
  const routes = {
    'GET /accounts?archived=false&limit=100': accounts,
    'POST /credit-cards': { status: 201, body: created },
  };
  const PUT = `PUT /credit-cards/${created.id}/debit-accounts`;

  it('links the chosen account right after creating the card, and offers no empty currency', async () => {
    const { calls } = stubApi({
      ...routes,
      [PUT]: { status: 200, body: { ...created, debitArsAccountId: BANK } },
    });
    const { router } = renderApp(<CreateCreditCardContainer />, { locale: 'en' });
    await userEvent.selectOptions(
      await screen.findByLabelText(en.creditCards.detail.debitArs),
      BANK,
    );
    expect(screen.queryByLabelText(en.creditCards.detail.debitUsd)).toBeNull();
    await fillAndSubmit();

    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/en/cards');
    });
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      debitArsAccountId: BANK,
      debitUsdAccountId: null,
    });
  });

  it('goes to the card page, which says so, when only the debit fails (sad path)', async () => {
    stubApi({ ...routes, [PUT]: 'network-error' });
    const { router } = renderApp(<CreateCreditCardContainer />, { locale: 'en' });
    await userEvent.selectOptions(
      await screen.findByLabelText(en.creditCards.detail.debitArs),
      BANK,
    );
    await fillAndSubmit();
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith(`/en/cards/${created.id}?debit=failed`);
    });
  });
});
