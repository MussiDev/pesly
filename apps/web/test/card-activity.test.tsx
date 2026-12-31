// @vitest-environment happy-dom
import type { CreditCardResponse, InstallmentPurchaseResponse } from '@pesly/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { buildPlastic, limitUse, plasticValuesOf } from '../src/features/credit-cards/card-plastic';
import {
  cardPeriodRange,
  cardSpending,
  recentPurchases,
} from '../src/features/credit-cards/card-spending';
import { CardLimit } from '../src/features/credit-cards/components/card-limit';
import { CardPlasticForm } from '../src/features/credit-cards/components/card-plastic-form';
import { CardSpendingPanel } from '../src/features/credit-cards/components/card-spending-panel';
import { CardActivityContainer } from '../src/features/credit-cards/containers/card-activity-container';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es } = CATALOGS;
const FOOD = '33333333-3333-4333-8333-333333333333';
const HOME = '44444444-4444-4444-8444-444444444444';

const card: CreditCardResponse = {
  id: '3f0c1a52-6a43-4e0e-9a33-6f1f2b5d7a10',
  name: 'Visa',
  closingDay: 24,
  dueDay: 5,
  arsAccountId: '11111111-1111-4111-8111-111111111111',
  usdAccountId: '22222222-2222-4222-8222-222222222222',
  debitArsAccountId: null,
  debitUsdAccountId: null,
  reminderDays: 3,
  lastFour: '4821',
  network: 'visa',
  creditLimit: '200000000',
  createdAt: '2026-10-06T12:00:00.000Z',
};

const purchase = (over: Partial<InstallmentPurchaseResponse>): InstallmentPurchaseResponse => ({
  id: 'p1',
  cardId: card.id,
  categoryId: HOME,
  amount: '100000',
  currency: 'ARS',
  installmentCount: 12,
  purchasedOn: '2026-12-10',
  note: 'Heladera',
  createdAt: '2026-12-10T12:00:00.000Z',
  installments: [],
  ...over,
});

describe('what is written on the card', () => {
  it('shows the saved values and sends null for an emptied one', () => {
    const values = plasticValuesOf(card, 'es');
    expect(values).toEqual({ lastFour: '4821', network: 'visa', creditLimit: '2.000.000,00' });
    expect(buildPlastic(values, 'es').body).toEqual({
      lastFour: '4821',
      network: 'visa',
      creditLimit: '200000000',
    });
    expect(buildPlastic({ lastFour: ' ', network: '', creditLimit: '' }, 'es').body).toEqual({
      lastFour: null,
      network: null,
      creditLimit: null,
    });
  });

  it.each(['48', '48a1', '4111111111111111'])(
    'refuses "%s" as the last digits (invalid input)',
    (lastFour) => {
      expect(buildPlastic({ lastFour, network: '', creditLimit: '0' }, 'es').errors).toEqual({
        lastFour: 'creditCards.errors.lastFourInvalid',
        creditLimit: 'creditCards.errors.creditLimitInvalid',
      });
    },
  );

  it('sends what the person types in the form', async () => {
    const onSave = vi.fn();
    renderApp(
      <CardPlasticForm card={card} pending={false} errors={{}} saved={false} onSave={onSave} />,
    );
    const digits = screen.getByLabelText(es.creditCards.plastic.lastFour);
    await userEvent.clear(digits);
    await userEvent.type(digits, '9999');
    await userEvent.click(screen.getByRole('button', { name: es.creditCards.plastic.save }));
    expect(onSave).toHaveBeenCalledWith({
      lastFour: '9999',
      network: 'visa',
      creditLimit: '2.000.000,00',
    });
  });
});

describe('the limit', () => {
  it('takes the whole debt from it, and a balance in favour takes nothing', () => {
    expect(limitUse(200_000_000n, 90_000_000n)).toEqual({ available: 110_000_000n, percent: 45 });
    expect(limitUse(200_000_000n, -500n)).toEqual({ available: 200_000_000n, percent: 0 });
  });

  it('says so when the debt is over it, and asks for it when it is missing', () => {
    const { unmount } = renderApp(<CardLimit creditLimit="100" debt={150n} />);
    expect(screen.getByText(es.creditCards.limit.over)).toBeDefined();
    unmount();
    renderApp(<CardLimit creditLimit={null} debt={150n} />);
    expect(screen.getByText(es.creditCards.limit.missing)).toBeDefined();
  });
});

describe('what the card was used for', () => {
  it('knows the days of each period, across a year', () => {
    expect(cardPeriodRange('thisMonth', '2027-02')).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
    });
    expect(cardPeriodRange('lastMonth', '2027-01')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(cardPeriodRange('lastThree', '2027-01')).toEqual({
      from: '2026-11-01',
      to: '2027-01-31',
    });
  });

  it('adds one-payment and installment purchases by category and currency, inside the period', () => {
    const range = { from: '2026-12-01', to: '2026-12-31' };
    const rows = [
      { categoryId: HOME, currency: 'ARS', type: 'expense', amount: '500', count: 1 },
      { categoryId: HOME, currency: 'ARS', type: 'income', amount: '900', count: 1 },
    ] as const;
    expect(
      cardSpending(
        [{ rows: [...rows] }],
        [purchase({}), purchase({ id: 'p2', purchasedOn: '2026-11-30' })],
        range,
      ),
    ).toEqual([{ categoryId: HOME, currency: 'ARS', amount: 100_500n }]);
  });

  it('keeps the five newest purchases of both kinds', () => {
    const plain = ['01', '02', '03', '04', '05'].map((day) => ({
      id: day,
      title: null,
      categoryId: FOOD,
      day: `2026-12-${day}`,
      currency: 'ARS' as const,
      amount: 1n,
    }));
    const recent = recentPurchases(plain, [purchase({})]);
    expect(recent.map((item) => item.id)).toEqual(['p1', '05', '04', '03', '02']);
    expect(recent[0]?.installments).toBe(12);
  });

  it('shows one currency at a time and says when there is nothing', async () => {
    const names = new Map([[FOOD, 'Comida']]);
    const { unmount } = renderApp(
      <CardSpendingPanel
        spending={[
          { categoryId: FOOD, currency: 'ARS', amount: 1000n },
          { categoryId: null, currency: 'USD', amount: 1299n },
        ]}
        categoryNames={names}
        period="thisMonth"
        onPeriod={vi.fn()}
      />,
    );
    expect(screen.getByText('Comida')).toBeDefined();
    await userEvent.selectOptions(screen.getByLabelText(es.creditCards.spending.currency), 'USD');
    expect(screen.getByText(es.creditCards.spending.noCategory)).toBeDefined();
    expect(screen.queryByText('Comida')).toBeNull();
    unmount();
    renderApp(
      <CardSpendingPanel
        spending={[]}
        categoryNames={names}
        period="lastMonth"
        onPeriod={vi.fn()}
      />,
    );
    expect(screen.getByText(es.creditCards.spending.empty)).toBeDefined();
  });

  it('error: offers a retry when it cannot be read', async () => {
    stubApi({});
    renderApp(<CardActivityContainer card={card} purchases={[]} />);
    for (const button of screen.getAllByRole('button', { name: es.fynix.load })) {
      await userEvent.click(button);
    }
    const alerts = await screen.findAllByRole('alert');
    expect(alerts).toHaveLength(2);
    expect(
      within(alerts[0] as HTMLElement).getByRole('button', { name: es.app.retry }),
    ).toBeDefined();
  });
});
