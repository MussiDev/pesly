// @vitest-environment happy-dom
import type { RecurringPaymentResponse } from '@pesly/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentCalendar } from '../src/features/recurring/components/payment-calendar';
import { RecurringFacts } from '../src/features/recurring/components/recurring-facts';
import { CATALOGS, renderApp } from './support/render-app';

const { es } = CATALOGS;
const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const lookups = {
  accounts: { [ACCOUNT]: { name: 'Bank', currency: 'ARS' as const } },
  categories: {},
};

const payment = (over: Partial<RecurringPaymentResponse> = {}): RecurringPaymentResponse => ({
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Rent',
  amount: '100000',
  accountId: ACCOUNT,
  categoryId: '33333333-3333-4333-8333-333333333333',
  frequency: 'monthly',
  weekday: null,
  dayOfMonth: 8,
  month: null,
  mode: 'confirmation',
  reminderDays: 3,
  status: 'active',
  nextDueDate: '2027-01-08',
  startDate: '2026-12-31',
  endDate: null,
  ...over,
});

const flat = (element: HTMLElement) => element.textContent.replace(/\s+/g, ' ');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-02T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('RecurringFacts', () => {
  it('counts the payments by status and adds the next twelve months of the active ones', () => {
    renderApp(
      <RecurringFacts
        payments={[payment(), payment({ status: 'paused', nextDueDate: null })]}
        lookups={lookups}
      />,
    );

    expect(screen.getAllByRole('definition').map(flat)).toEqual(['1', '1', '$ 12.000']);
  });

  it('error: says when a payment has an account it does not know', () => {
    renderApp(<RecurringFacts payments={[payment()]} lookups={{ accounts: {}, categories: {} }} />);

    expect(screen.getByText(es.recurring.facts.incomplete)).toBeTruthy();
  });
});

describe('PaymentCalendar', () => {
  it('opens the payments of a day and adds up the month', async () => {
    renderApp(<PaymentCalendar payments={[payment()]} lookups={lookups} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: /Rent/ }));

    const link = screen.getByRole('link', { name: /Rent/ });
    expect(link.getAttribute('href')).toContain('/recurring/22222222');
    expect(within(link).getByText(/Rent/)).toBeTruthy();
    expect(flat(document.body)).toContain('$ 1.000');
  });

  it('says so when nothing is due in the month', async () => {
    renderApp(<PaymentCalendar payments={[payment({ status: 'paused' })]} lookups={lookups} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: es.fynix.next }));

    expect(flat(document.body)).toContain(es.fynix.noPayments);
    expect(screen.queryByRole('button', { name: /Rent/ })).toBeNull();
  });
});
