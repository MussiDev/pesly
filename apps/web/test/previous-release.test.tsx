// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { categoryDetailResponseSchema, dashboardResponseSchema } from '@pesly/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CategorySpendingScreen } from '../src/features/category-spending/category-spending-screen';
import { toDashboardView } from '../src/features/dashboard/contract/dashboard-adapter';
import { loadScreenCopy } from '../src/lib/local-store/screen-copy';
import type { LocalStore } from '../src/lib/local-store/stores';
import { renderApp } from './support/render-app';

/**
 * The web app is published before the API: until the API follows, and in saved screen copies, it
 * reads answers of the previous release. Delete with the "previous release" fields.
 */
const ID = '00000000-0000-4000-8000-000000000001';

const amounts = { ars: '0', usd: '0' };
const converted = { ...amounts, total: '0', reason: null };

const OLD_DASHBOARD = {
  currency: 'ARS',
  today: '2026-10-12',
  available: converted,
  dueSoon: converted,
  investments: converted,
  rate: null,
  netWorth: {
    ...converted,
    holdingsWithoutPrice: 0,
    parts: {
      accounts: amounts,
      investments: amounts,
      groups: amounts,
      installmentDebt: amounts,
    },
  },
  month: {
    from: '2026-10-01',
    to: '2026-10-12',
    expenses: '100',
    income: '0',
    net: '-100',
    change: { expenses: null, income: null, net: null },
    unconvertedShareCount: 0,
    unconvertedInstallmentCount: 0,
    pendingCard: { amount: '500', nextDueDate: '2026-10-20', unconvertedCount: 0 },
  },
  categories: [],
  budgets: [],
  upcoming: [],
  actions: [],
  groups: { owedToYou: amounts, youOwe: amounts },
  insight: null,
  firstSteps: { hasAccount: true, hasMovement: true, show: false },
};

describe('the previous release, read by this web app', () => {
  it('shows no amount to pay instead of passing off the old pending figure as one', () => {
    const view = toDashboardView(dashboardResponseSchema.parse(OLD_DASHBOARD), {
      locale: 'es',
      otherLabel: 'Otros',
      uncategorizedLabel: 'Sin categoría',
    });

    expect(view.month.pendingCard.amounts).toEqual([]);
    expect(view.month.leftOutCount).toBe(0);
  });

  it('opens a dashboard copy saved on the device in the old shape', async () => {
    const saved = { data: { dashboard: OLD_DASHBOARD }, savedAt: '2026-10-12T10:00:00.000Z' };
    const store = { get: () => Promise.resolve(saved) } as unknown as LocalStore;

    const copy = await loadScreenCopy(
      store,
      'screen:dashboard',
      z.object({ dashboard: dashboardResponseSchema }),
    );

    expect(copy?.data.dashboard.month.expenses).toBe('100');
  });

  it('lists a card purchase and a numbered installment of an old category detail', () => {
    const item = {
      day: '2026-09-15',
      dueDate: '2026-10-09',
      label: null,
      category: null,
      currency: 'ARS',
      originalAmount: '500',
      amount: '500',
      movementId: null,
      cardId: null,
      installment: null,
      group: null,
    };
    const data = categoryDetailResponseSchema.parse({
      currency: 'ARS',
      month: '2026-10',
      categoryId: ID,
      name: 'Comida',
      defaultKey: null,
      total: '1000',
      items: [
        { ...item, key: 'a', source: 'cardPurchase', movementId: ID },
        { ...item, key: 'b', source: 'installment', installment: { number: 2, count: 6 } },
      ],
      unconvertedShareCount: 0,
      unconvertedInstallmentCount: 0,
    });

    renderApp(
      <CategorySpendingScreen
        locale="es"
        categoryId={ID}
        month="2026-10"
        state={{ status: 'ready', data }}
        onRetry={() => undefined}
      />,
      { locale: 'es' },
    );

    expect(screen.getByText(/Compra con tarjeta del 15/)).toBeTruthy();
    expect(screen.getByText(/Cuota 2 de 6 · 15/)).toBeTruthy();
  });
});
