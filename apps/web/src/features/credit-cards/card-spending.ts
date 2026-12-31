import type {
  CreditCardResponse,
  InstallmentPurchaseResponse,
  MovementSummaryResponse,
} from '@pesly/shared';
import { addMonths } from '@pesly/shared';
import { periodRange } from '@/features/movements/movement-period';

export const CARD_PERIODS = ['thisMonth', 'lastMonth', 'lastThree'] as const;
export type CardPeriod = (typeof CARD_PERIODS)[number];

/** The first and the last day of a period, from the current month of the person. */
export function cardPeriodRange(period: CardPeriod, month: string): { from: string; to: string } {
  const first = period === 'thisMonth' ? month : addMonths(month, period === 'lastMonth' ? -1 : -2);
  const last = period === 'lastMonth' ? first : month;
  return {
    from: `${first}-01`,
    to: periodRange({ kind: 'month', month: last }).to ?? `${last}-28`,
  };
}

export interface CardSpend {
  categoryId: string | null;
  currency: 'ARS' | 'USD';
  amount: bigint;
}

/**
 * What was bought with the card, by category and currency: the purchases of one payment and the
 * installment ones, whole on the day of the purchase, which is how Spent counts them everywhere.
 */
export function cardSpending(
  summaries: readonly MovementSummaryResponse[],
  purchases: readonly InstallmentPurchaseResponse[],
  range: { from: string; to: string },
): CardSpend[] {
  const totals = new Map<string, CardSpend>();
  const add = (categoryId: string | null, currency: CardSpend['currency'], amount: bigint) => {
    const key = `${currency}:${categoryId ?? ''}`;
    const current = totals.get(key);
    totals.set(key, { categoryId, currency, amount: (current?.amount ?? 0n) + amount });
  };
  for (const { rows } of summaries) {
    for (const row of rows) {
      if (row.type === 'expense') add(row.categoryId, row.currency, BigInt(row.amount));
    }
  }
  for (const purchase of purchases) {
    if (purchase.purchasedOn >= range.from && purchase.purchasedOn <= range.to) {
      add(purchase.categoryId, purchase.currency, BigInt(purchase.amount));
    }
  }
  return [...totals.values()];
}

export interface CardPurchase {
  id: string;
  title: string | null;
  categoryId: string | null;
  /** `YYYY-MM-DD` in the person's zone. */
  day: string;
  currency: 'ARS' | 'USD';
  amount: bigint;
  installments: number | null;
}

export const RECENT_PURCHASES = 5;

/** The newest purchases of both kinds. */
export function recentPurchases(
  movements: readonly Omit<CardPurchase, 'installments'>[],
  purchases: readonly InstallmentPurchaseResponse[],
): CardPurchase[] {
  return [
    ...movements.map((movement) => ({ ...movement, installments: null })),
    ...purchases.map((purchase) => ({
      id: purchase.id,
      title: purchase.note,
      categoryId: purchase.categoryId,
      day: purchase.purchasedOn,
      currency: purchase.currency,
      amount: BigInt(purchase.amount),
      installments: purchase.installmentCount,
    })),
  ]
    .sort((a, b) => (a.day === b.day ? 0 : a.day > b.day ? -1 : 1))
    .slice(0, RECENT_PURCHASES);
}

/** The two accounts behind a card, with the currency each one keeps. */
export function cardAccountIds(card: CreditCardResponse) {
  return [
    { currency: 'ARS', accountId: card.arsAccountId },
    { currency: 'USD', accountId: card.usdAccountId },
  ] as const;
}
