import type {
  CreditCardResponse,
  InstallmentPurchaseResponse,
  MovementGroupLink,
  MovementSummaryResponse,
  StatementExpense,
  StatementResponse,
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
  /** The movement, or the purchase when it is in installments. */
  id: string;
  title: string | null;
  categoryId: string | null;
  /** `YYYY-MM-DD` in the person's zone; `null` when an older API does not say it. */
  day: string | null;
  currency: 'ARS' | 'USD';
  amount: bigint;
  /** How many installments it was bought in; `null` for one payment. */
  installments: number | null;
  /** The installment a statement bills; absent when the row is the whole purchase. */
  installmentNumber?: number;
  /** A refund: it lowers the statement and belongs to no group. */
  refund?: boolean;
  /** The group expense it was sent to; `null` while it is only the owner's. */
  groupExpense?: Pick<MovementGroupLink, 'groupId' | 'expenseId'> | null;
  /** What the others owe of it, when it leaves the owner's spending once the statement is paid. */
  othersAmount?: bigint;
  /** The API can send this installment to a group. */
  sendable?: boolean;
  /** The device holds a change of it the server does not have yet, so it cannot be sent. */
  queued?: boolean;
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
    .sort(newestFirst)
    .slice(0, RECENT_PURCHASES);
}

/** By day, newest first; one with no known day goes last. */
function newestFirst(a: CardPurchase, b: CardPurchase): number {
  return (b.day ?? '').localeCompare(a.day ?? '');
}

/**
 * Everything a statement bills, newest first: the movements the API lists for it and its
 * installments. What an older API leaves out of an installment is read from its purchase.
 */
export function statementPurchases(
  statement: Pick<StatementResponse, 'installments'>,
  expenses: readonly StatementExpense[],
  purchases: readonly InstallmentPurchaseResponse[],
): CardPurchase[] {
  return [
    ...expenses.map((expense) => ({
      id: expense.movementId,
      title: expense.note,
      categoryId: expense.categoryId,
      day: expense.day,
      currency: expense.currency,
      amount: BigInt(expense.amount),
      installments: null,
      refund: expense.kind === 'refund',
      groupExpense: expense.groupExpense,
      ...(expense.groupPart ? { othersAmount: BigInt(expense.groupPart.othersAmount) } : {}),
    })),
    ...statement.installments.map((installment) => {
      const purchase = purchases.find((item) => item.id === installment.purchaseId);
      return {
        id: installment.purchaseId,
        title: (installment.note === undefined ? purchase?.note : installment.note) ?? null,
        categoryId: installment.categoryId,
        day: installment.purchasedOn ?? purchase?.purchasedOn ?? null,
        currency: installment.currency,
        amount: BigInt(installment.amount),
        installments: installment.count,
        installmentNumber: installment.number,
        groupExpense: installment.groupPart
          ? { groupId: installment.groupPart.groupId, expenseId: installment.groupPart.expenseId }
          : null,
        sendable: installment.groupPart !== undefined,
        ...(installment.groupPart
          ? { othersAmount: BigInt(installment.groupPart.othersAmount) }
          : {}),
      };
    }),
  ].sort(newestFirst);
}

/** The two accounts behind a card, with the currency each one keeps. */
export function cardAccountIds(card: CreditCardResponse) {
  return [
    { currency: 'ARS', accountId: card.arsAccountId },
    { currency: 'USD', accountId: card.usdAccountId },
  ] as const;
}
