import type { GroupAmounts } from '@/lib/group-amounts';

export type ReportKind = 'categories' | 'incomeExpenses' | 'netWorth';

export type ReportCurrency = 'ARS' | 'USD';

/** One row of the spending list; `percent` is a whole number, `underOne` marks a positive row below 1%. */
export interface CategoryRowView {
  key: string;
  label: string;
  amount: bigint;
  percent: number;
  underOne: boolean;
  /** Null for group shares, which have no category page. */
  categoryId?: string | null | undefined;
  /** The catalog icon of a default category. */
  icon?: string | undefined;
  /** The catalog colour of a default category; others take the ring's own colours. */
  color?: string | undefined;
}

export interface CategoriesView {
  currency: ReportCurrency;
  from: string;
  to: string;
  total: bigint;
  rows: CategoryRowView[];
  unconvertedShareCount: number;
  unconvertedInstallmentCount: number;
  unconvertedRefundCount: number;
}

export interface MonthView {
  /** `YYYY-MM`. */
  month: string;
  /** With what came back from the groups (`groups.received`). */
  income: bigint;
  expenses: bigint;
  /** Income plus what was compensated, minus expenses and what was paid for others. */
  net: bigint;
  groups: GroupAmounts;
}

export interface IncomeExpensesView {
  currency: ReportCurrency;
  from: string;
  to: string;
  months: MonthView[];
  unconvertedShareCount: number;
  unconvertedInstallmentCount: number;
  unconvertedRefundCount: number;
  unconvertedGroupCount: number;
}

/** `ars` and `usd` are in their own currencies; `total` is in the display currency, null with a reason. */
export interface NetWorthPointView {
  date: string;
  ars: bigint;
  usd: bigint;
  total: bigint | null;
  reason: 'no_rate' | null;
  incomplete: boolean;
}

export interface NetWorthView {
  currency: ReportCurrency;
  from: string;
  to: string;
  points: NetWorthPointView[];
}
