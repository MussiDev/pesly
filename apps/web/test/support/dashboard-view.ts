import type { DashboardView } from '../../src/features/dashboard/dashboard-view';

/** A home with nothing due and nothing spent; each test says only what it is about. */
export function dashboardView(over: Partial<DashboardView> = {}): DashboardView {
  return {
    today: '2026-10-12',
    currency: 'ARS',
    available: { total: 67000000n, ars: 60000000n, usd: 50000n },
    dueSoon: { total: 4500000n, ars: 4500000n, usd: 0n },
    investments: { total: 2800000n, ars: 0n, usd: 20000n, holdingsWithoutPrice: 0 },
    rate: { type: 'blue', value: 14000000n },
    month: {
      expenses: { value: 24000000n, change: 20 },
      income: { value: 80000000n, change: null },
      paidForOthers: 0n,
      net: { value: 56000000n, change: null },
      leftOutCount: 0,
      pendingCard: { amounts: [], nextDueDate: null },
    },
    categories: [],
    budgets: [],
    toPay: [],
    groups: { owedToYou: { ARS: 0n, USD: 0n }, youOwe: { ARS: 0n, USD: 0n } },
    insight: null,
    firstSteps: { hasAccount: true, hasMovement: true, show: false },
    ...over,
  };
}
