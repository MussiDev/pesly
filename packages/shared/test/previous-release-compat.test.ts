import { describe, expect, it } from 'vitest';
import {
  categoryDetailResponseSchema,
  dashboardMonthSchema,
  expensesByCategoryResponseSchema,
  incomeExpensesResponseSchema,
} from '../src';

/**
 * The web app is published before the API, so it reads the previous release's answers for a while
 * (and its own saved copies of them). Delete with the "previous release" fields.
 */
const ID = '00000000-0000-4000-8000-000000000001';

describe('answers of the previous release against the current schemas', () => {
  it('reads a dashboard month with the single pending amount, saying nothing per currency', () => {
    const month = dashboardMonthSchema.parse({
      from: '2026-10-01',
      to: '2026-10-06',
      expenses: '100',
      income: '0',
      net: '-100',
      change: { expenses: null, income: null, net: null },
      unconvertedShareCount: 0,
      unconvertedInstallmentCount: 0,
      pendingCard: { amount: '500', nextDueDate: '2026-10-09', unconvertedCount: 1 },
    });

    // The old amount is not what is owed by due date, so it is never shown as such.
    expect(month.pendingCard.amounts).toBeNull();
    expect(month.unconvertedRefundCount).toBe(0);
  });

  it('reads both flow reports with no refund count', () => {
    const base = {
      currency: 'ARS',
      from: '2026-10-01',
      to: '2026-10-06',
      unconvertedShareCount: 0,
      unconvertedInstallmentCount: 0,
    };

    expect(
      expensesByCategoryResponseSchema.parse({ ...base, total: '0', categories: [] })
        .unconvertedRefundCount,
    ).toBe(0);
    expect(incomeExpensesResponseSchema.parse({ ...base, months: [] }).unconvertedRefundCount).toBe(
      0,
    );
  });

  it('reads a category detail with card purchases and numbered installments', () => {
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

    const detail = categoryDetailResponseSchema.parse({
      currency: 'ARS',
      month: '2026-10',
      categoryId: ID,
      name: 'Food',
      defaultKey: null,
      total: '1000',
      items: [
        { ...item, key: 'a', source: 'cardPurchase', movementId: ID },
        { ...item, key: 'b', source: 'installment', installment: { number: 2, count: 6 } },
      ],
      unconvertedShareCount: 0,
      unconvertedInstallmentCount: 0,
    });

    expect(detail.items[1]).toMatchObject({
      installment: { number: 2, count: 6 },
      installmentCount: null,
    });
  });
});
