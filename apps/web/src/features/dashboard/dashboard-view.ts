import type { RateType } from '@pesly/shared';

export type Currency = 'ARS' | 'USD';

export type BudgetStatus = 'on_track' | 'close' | 'over';

/** Every amount is a `bigint` in minor units. `total` is null when a part has no rate to convert it. */
export interface ConvertedView {
  total: bigint | null;
  ars: bigint;
  usd: bigint;
}

/** The stored rate behind every conversion, ARS per USD scaled by 10,000. */
export interface RateView {
  type: RateType;
  value: bigint;
}

export interface ChangedAmount {
  value: bigint;
  /** Whole percent against the same period of the previous month; null when there is none. */
  change: number | null;
}

export interface MonthView {
  expenses: ChangedAmount;
  income: ChangedAmount;
  net: ChangedAmount;
  /** The others' part of what the person paid this month; it is not in `expenses`. */
  paidForOthers: bigint;
  /** Shares, installment purchases and refunds left out of the figures for lack of a frozen rate. */
  leftOutCount: number;
  /** Still owed on the card statements due this month: money to pay, not spending (P-08). */
  pendingCard: PendingCardView;
}

export interface PendingCardView {
  /** Only the currencies that owe something, pesos first. */
  amounts: { currency: Currency; value: bigint }[];
  /** `YYYY-MM-DD` of the earliest of those statements; null when nothing is owed. */
  nextDueDate: string | null;
}

export interface CategoryView {
  /** Unique per row. */
  key: string;
  /** Already resolved in the active language; never empty. */
  label: string;
  amount: bigint;
  /** Whole percent, rounded the way the category report does. */
  share: number;
  /** A positive amount below 1%: it reads "<1%", never "0%". */
  underOne?: boolean;
  /** The colour key of a default category; custom ones take a neutral palette. */
  color?: string | undefined;
  /** The month's expenses of this category in the movements list; absent for what has no category. */
  href?: string | undefined;
}

export interface BudgetView {
  id: string;
  name: string;
  currency: Currency;
  percent: number;
  status: BudgetStatus;
  href: string;
}

/**
 * What the person can do about a payment from the home: record that a statement was paid, confirm a
 * payment whose day came, or nothing when it is recorded by itself or its day has not come.
 */
export type DueAction = 'record' | 'confirm' | 'automatic' | 'none';

/** Something to pay within the week. The links are built by the adapter, never from free text. */
export interface DueItemView {
  key: string;
  kind: 'statement' | 'payment';
  href: string;
  action: DueAction;
  /** Where the action is done; null when there is none. */
  actionHref: string | null;
  overdue: boolean;
  name: string | null;
  /** `YYYY-MM-DD`. */
  date: string;
  amounts: { currency: Currency; value: bigint }[];
  /** It takes from the available money; a payment from savings or a credit card does not. */
  fromAvailable: boolean;
}

export interface GroupsView {
  owedToYou: Record<Currency, bigint>;
  youOwe: Record<Currency, bigint>;
}

export interface InsightView {
  label: string;
  share: number;
  change: number | null;
}

export interface FirstStepsView {
  hasAccount: boolean;
  hasMovement: boolean;
  show: boolean;
}

export interface DashboardView {
  /** The person's own day, `YYYY-MM-DD`. */
  today: string;
  currency: Currency;
  /** The money the user can spend now. */
  available: ConvertedView;
  /** What leaves the available money within the week, overdue payments included. */
  dueSoon: ConvertedView;
  investments: ConvertedView & { holdingsWithoutPrice: number };
  rate: RateView | null;
  month: MonthView;
  categories: CategoryView[];
  budgets: BudgetView[];
  /** By date, the overdue ones first. */
  toPay: DueItemView[];
  groups: GroupsView;
  insight: InsightView | null;
  firstSteps: FirstStepsView;
}
