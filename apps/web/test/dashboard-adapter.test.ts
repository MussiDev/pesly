import { describe, expect, it } from 'vitest';
import { dashboardResponseSchema } from '@pesly/shared';
import { toDashboardView } from '../src/features/dashboard/contract/dashboard-adapter';
import { formatCount, formatWholePercent } from '../src/features/dashboard/format';

const ID = '3f0c1a52-6a43-4e0e-9a33-6f1f2b5d7a10';
const ID2 = '9b1d2c34-1e5f-4a67-8b90-0c1d2e3f4a5b';
const OTHER = 'Other';

const PARTS = {
  accounts: { ars: '90000000', usd: '100000' },
  investments: { ars: '10000000', usd: '0' },
  groups: { ars: '0', usd: '0' },
  installmentDebt: { ars: '0', usd: '0' },
};

// A body in the shape of the shared schema (packages/shared/src/dashboard/dashboard.ts).
function body(patch: Record<string, unknown> = {}) {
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
      holdingsWithoutPrice: 2,
      parts: PARTS,
    },
    month: {
      from: '2026-10-01',
      to: '2026-10-12',
      expenses: '24000000',
      income: '80000000',
      net: '-5600',
      change: { expenses: 20, income: null, net: -5 },
      unconvertedShareCount: 1,
      unconvertedInstallmentCount: 2,
      unconvertedRefundCount: 0,
      pendingCard: { amounts: { ars: '150000', usd: '0' }, nextDueDate: '2026-10-20' },
    },
    categories: [],
    budgets: [],
    upcoming: [],
    actions: [],
    groups: { owedToYou: { ars: '3000000', usd: '0' }, youOwe: { ars: '0', usd: '5000' } },
    insight: null,
    firstSteps: { hasAccount: true, hasMovement: false, show: false },
    ...patch,
  };
}

function raw(patch: Record<string, unknown> = {}) {
  return dashboardResponseSchema.parse(body(patch));
}

const view = (patch: Record<string, unknown> = {}, locale: 'es' | 'en' = 'en') =>
  toDashboardView(raw(patch), { locale, otherLabel: OTHER, uncategorizedLabel: 'Sin categoría' });

describe('toDashboardView', () => {
  it('adds the groups of the month to its income and result, with their own changes', () => {
    const month = {
      ...body().month,
      groups: {
        paidForOthers: '500',
        received: '170',
        returned: '2000',
        compensated: '80',
        withoutAccount: '0',
        change: { income: 7, net: null },
        unconvertedCount: 1,
      },
    };
    expect(view({ month }).month).toMatchObject({
      expenses: { value: 24000000n },
      income: { value: 80000170n, change: 7 },
      net: { value: -5850n, change: null },
      paidForOthers: 500n,
      leftOutCount: 4,
    });
    expect(view().month.paidForOthers).toBe(0n);
  });

  it('turns amount strings into bigint and keeps the currency, ARS and USD (AC-01, AC-50)', () => {
    const result = view();
    expect(result.currency).toBe('ARS');
    expect(result.today).toBe('2026-10-12');
    expect(result.dueSoon).toEqual({ total: 4500000n, ars: 4500000n, usd: 0n });
    expect(result.investments).toEqual({
      total: 2800000n,
      ars: 0n,
      usd: 20000n,
      holdingsWithoutPrice: 2,
    });
    expect(result.rate).toEqual({ type: 'blue', value: 14000000n });
    expect(result.month.net.value).toBe(-5600n);
    expect(result.month.leftOutCount).toBe(3);
    expect(result.month.pendingCard).toEqual({
      amounts: [{ currency: 'ARS', value: 150000n }],
      nextDueDate: '2026-10-20',
    });
    expect(view({ currency: 'USD' }).currency).toBe('USD');
  });

  it('maps the available money into bigint with its parts (AC-18, AC-20)', () => {
    expect(view().available).toEqual({
      total: 67000000n,
      ars: 60000000n,
      usd: 50000n,
    });
  });

  it('keeps both available parts and no total on no_rate (AC-21)', () => {
    const result = view({ available: { ars: '5', usd: '7', total: null, reason: 'no_rate' } });
    expect(result.available).toEqual({ total: null, ars: 5n, usd: 7n });
  });

  it('keeps both parts and no total on no_rate, no rate, and a null change null (AC-05, AC-09)', () => {
    const result = view({
      investments: { ars: '5', usd: '7', total: null, reason: 'no_rate' },
      dueSoon: { ars: '1', usd: '2', total: null, reason: 'no_rate' },
      rate: null,
    });
    expect(result.investments).toMatchObject({ total: null, ars: 5n, usd: 7n });
    expect(result.dueSoon).toEqual({ total: null, ars: 1n, usd: 2n });
    expect(result.rate).toBeNull();
    expect(result.month.income.change).toBeNull();
    expect(result.month.expenses.change).toBe(20);
  });

  it('keeps the budget statuses and their order (AC-17)', () => {
    const budgets = (['over', 'close', 'on_track'] as const).map((status, i) => ({
      budgetId: ID,
      name: `B${i}`,
      currency: 'USD',
      available: '1000',
      spent: '500',
      percentUsed: 120 - i * 40,
      status,
    }));
    const result = view({ budgets });
    expect(result.budgets.map((b) => b.status)).toEqual(['over', 'close', 'on_track']);
    expect(result.budgets[0]).toMatchObject({ id: ID, currency: 'USD', percent: 120 });
    expect(result.budgets[0]?.href).toBe(`/budgets/${ID}`);
  });

  it('names categories in the active language, then the response name, then the generic label (AC-48)', () => {
    const categories = [
      { categoryId: null, defaultKey: 'food', name: null, amount: '1', sharePercent: 50 },
      { categoryId: ID, defaultKey: 'nope-unknown', name: 'Mine', amount: '2', sharePercent: 30 },
      { categoryId: ID2, defaultKey: 'nope-unknown', name: null, amount: '3', sharePercent: 20 },
      { categoryId: null, defaultKey: null, name: '  ', amount: '4', sharePercent: 0 },
    ];
    const en = view({ categories }, 'en').categories;
    const es = view({ categories }, 'es').categories;
    expect(en[0]?.label).toBe('Food');
    expect(es[0]?.label).toBe('Comida');
    expect(en[1]?.label).toBe('Mine');
    expect(en[2]?.label).toBe(OTHER);
    // A row with no category at all is the shares and card refunds (P-08).
    expect(en[3]?.label).toBe('Sin categoría');
    expect(new Set(en.map((c) => c.key)).size).toBe(4);
    expect(en[0]?.amount).toBe(1n);
    // A category opens its spending detail of the month; a row without one only informs.
    expect(en[1]?.href).toBe(`/categories/spending?id=${ID}&month=2026-10`);
    expect(en[0]?.href).toBeUndefined();
  });

  it('puts what is due in one list, overdue first, with real links and its action (AC-19, AC-21)', () => {
    const { toPay } = view({
      upcoming: [
        {
          kind: 'recurring_payment',
          paymentId: ID,
          date: '2026-10-15',
          name: 'Rent',
          currency: 'ARS',
          amount: '100',
          fromAvailable: true,
          automatic: true,
        },
        {
          kind: 'recurring_payment',
          paymentId: ID2,
          date: '2026-10-16',
          name: 'Course',
          currency: 'USD',
          amount: '70',
          fromAvailable: false,
          automatic: false,
        },
        {
          kind: 'card_statement',
          cardId: ID2,
          statementId: ID,
          date: '2026-10-14',
          name: 'Visa',
          currency: 'ARS',
          amount: '50',
          fromAvailable: true,
        },
        {
          kind: 'card_statement',
          cardId: ID2,
          statementId: ID,
          date: '2026-10-14',
          name: 'Visa',
          currency: 'USD',
          amount: '9',
          fromAvailable: true,
        },
      ],
      actions: [
        {
          kind: 'pending_occurrence',
          dueDate: '2026-10-12',
          name: 'Gym',
          occurrenceId: ID2,
          owed: { ars: '30', usd: '0' },
          fromAvailable: true,
        },
        {
          kind: 'overdue_occurrence',
          dueDate: '2026-10-01',
          name: 'Phone',
          occurrenceId: ID,
          owed: { ars: '20', usd: '0' },
          fromAvailable: true,
        },
        {
          kind: 'unpaid_statement',
          dueDate: '2026-10-05',
          name: 'Master',
          statementId: ID2,
          cardId: ID,
          owed: { ars: '10', usd: '5' },
          fromAvailable: true,
        },
      ],
    });

    expect(toPay.map((item) => item.name)).toEqual([
      'Phone',
      'Master',
      'Gym',
      'Visa',
      'Rent',
      'Course',
    ]);
    expect(toPay.map((item) => item.overdue)).toEqual([true, true, false, false, false, false]);
    // The web has no occurrence route: they open the recurring list. A statement opens its card.
    expect(toPay.map((item) => item.href)).toEqual([
      '/recurring',
      `/cards/${ID}`,
      '/recurring',
      `/cards/${ID2}`,
      `/recurring/${ID}`,
      `/recurring/${ID2}`,
    ]);
    expect(toPay.map((item) => item.action)).toEqual([
      'confirm',
      'record',
      'confirm',
      'record',
      'automatic',
      'none',
    ]);
    expect(toPay[1]?.actionHref).toBe(`/cards/${ID}/payments/new?statement=${ID2}`);
    expect(toPay[5]?.actionHref).toBeNull();
    expect(toPay[5]?.fromAvailable).toBe(false);
    // One statement is one row, with what it asks in each currency; a zero is left out.
    expect(toPay[3]?.amounts).toEqual([
      { currency: 'ARS', value: 50n },
      { currency: 'USD', value: 9n },
    ]);
    expect(toPay[0]?.amounts).toEqual([{ currency: 'ARS', value: 20n }]);
  });

  it('rejects a non-UUID id in an entry and an unknown kind at the parser', () => {
    const upcoming = {
      kind: 'recurring_payment',
      date: '2026-10-15',
      name: 'x',
      currency: 'ARS',
      amount: '1',
      fromAvailable: true,
      automatic: false,
    };
    expect(() => raw({ upcoming: [{ ...upcoming, paymentId: ID }] })).not.toThrow();
    expect(() => raw({ upcoming: [{ ...upcoming, paymentId: '../x' }] })).toThrow();
    expect(() => raw({ upcoming: [{ ...upcoming, kind: 'weird', paymentId: ID }] })).toThrow();
  });

  it('maps groups, insight and first steps', () => {
    const result = view({
      insight: {
        categoryId: null,
        defaultKey: 'food',
        name: null,
        amount: '10',
        sharePercent: 32,
        changePercent: 40,
      },
    });
    expect(result.groups.owedToYou).toEqual({ ARS: 3000000n, USD: 0n });
    expect(result.groups.youOwe).toEqual({ ARS: 0n, USD: 5000n });
    expect(result.insight).toEqual({ label: 'Food', share: 32, change: 40 });
    expect(result.firstSteps).toEqual({ hasAccount: true, hasMovement: false, show: false });
    expect(view().insight).toBeNull();
  });
});

describe('dashboard formatters', () => {
  it('formats whole percents and counts with the locale grouping', () => {
    expect(formatWholePercent(60, 'en')).toBe('60%');
    expect(formatWholePercent(100000, 'en')).toBe('100,000%');
    expect(formatWholePercent(100000, 'es')).toBe('100.000%');
    expect(formatCount(1234, 'en')).toBe('1,234');
    expect(formatCount(1234, 'es')).toBe('1.234');
  });
});
