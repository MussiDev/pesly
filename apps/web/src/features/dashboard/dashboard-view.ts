export type Currency = 'ARS' | 'USD';

export type BudgetStatus = 'on_track' | 'close' | 'over';

/** Every amount is a `bigint` in minor units. */
export interface NetWorthView {
  total: bigint | null;
  reason: 'no_rate' | null;
  ars: bigint;
  usd: bigint;
  holdingsWithoutPrice: number;
}

/** The money the user can spend now; `total` is null when a part has no rate to convert it. */
export interface AvailableView {
  total: bigint | null;
  reason: 'no_rate' | null;
  ars: bigint;
  usd: bigint;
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
  /** Shares and installments left out of the figures for lack of a frozen rate. */
  leftOutCount: number;
  /** Card amounts of this month's statements not paid yet, left out of the figures (FEAT-015). */
  pendingCard: PendingCardView;
}

export interface PendingCardView {
  value: bigint;
  /** `YYYY-MM-DD` of the earliest pending statement; null when nothing is pending. */
  nextDueDate: string | null;
  /** Pending installments with no rate to the display currency. */
  leftOutCount: number;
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
  /** The month's expenses of this category in the movements list; absent for unmatched shares. */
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

/** An upcoming entry or a server action; `href` is built by the adapter, never from free text. */
export interface UpcomingView {
  kind: string;
  href: string;
  overdue: boolean;
  name: string | null;
  date: string | null;
  amount: bigint | null;
  currency: Currency | null;
}

export type ActionView = UpcomingView;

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

export interface SeriesPointView {
  date: string;
  ars: bigint;
  usd: bigint;
  total: bigint | null;
  reason: 'no_rate' | null;
}

/** The series with the currency its totals were converted to, which may differ from the dashboard's. */
export interface SeriesView {
  currency: Currency;
  points: SeriesPointView[];
}

export interface DashboardView {
  currency: Currency;
  available: AvailableView;
  netWorth: NetWorthView;
  month: MonthView;
  categories: CategoryView[];
  budgets: BudgetView[];
  upcoming: UpcomingView[];
  actions: ActionView[];
  groups: GroupsView;
  insight: InsightView | null;
  firstSteps: FirstStepsView;
}
