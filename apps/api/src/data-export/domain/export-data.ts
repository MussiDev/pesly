import type { DataExportMonths, RateType } from '@pesly/shared';

type Currency = 'ARS' | 'USD';

/** The window of one export (FEAT-018 FR-02), in the user's zone. */
export interface ExportWindow {
  /** First day of the period, `YYYY-MM-DD`. */
  from: string;
  /** Today, `YYYY-MM-DD`. */
  to: string;
  /** The instant `from` starts at in the user's zone; movements on or after it are exported. */
  fromInstant: Date;
  /** The statement period one month before `from`: its due date can fall in the window. */
  firstPeriod: string;
  /** The instant the day after `to` starts; null when the period runs until now. */
  untilInstant: Date | null;
  /** The last statement period of a range that ends before now; null when it runs until now. */
  lastPeriod: string | null;
  /** Null for a range given as two dates. */
  months: DataExportMonths | null;
  timeZone: string;
}

export interface ExportProfile {
  displayName: string | null;
  language: 'es' | 'en';
  timeZone: string;
  displayCurrency: Currency;
  defaultRateType: RateType;
}

export interface ExportAccount {
  id: string;
  name: string;
  type: 'cash' | 'bank_account' | 'digital_wallet' | 'credit_card' | 'savings';
  currency: Currency;
  openingBalance: bigint;
  archived: boolean;
}

export interface ExportCategory {
  id: string;
  kind: 'expense' | 'income';
  parentId: string | null;
  name: string | null;
  defaultKey: string | null;
  archived: boolean;
}

export interface ExportMovement {
  id: string;
  type: 'expense' | 'income' | 'transfer' | 'exchange' | 'adjustment';
  occurredAt: Date;
  accountId: string;
  currency: Currency;
  categoryId: string | null;
  amount: bigint;
  destinationAccountId: string | null;
  destinationAmount: bigint | null;
  rate: bigint | null;
  rateType: RateType | null;
  note: string | null;
  tags: string[];
  groupExpensePayment: boolean;
}

export interface ExportCreditCard {
  id: string;
  name: string;
  closingDay: number;
  dueDay: number;
  arsAccountId: string;
  usdAccountId: string;
}

export interface ExportStatement {
  cardId: string;
  period: string;
  closingDate: string;
  dueDate: string;
}

export interface ExportInstallmentPurchase {
  id: string;
  cardId: string;
  categoryId: string;
  currency: Currency;
  totalAmount: bigint;
  installmentCount: number;
  purchasedOn: string;
  note: string | null;
  cancelled: boolean;
  installments: { number: number; period: string; amount: bigint }[];
}

export interface ExportGroupExpense {
  id: string;
  groupId: string;
  groupName: string;
  occurredAt: Date;
  description: string;
  categoryName: string | null;
  categoryDefaultKey: string | null;
  currency: Currency;
  amount: bigint;
  myShare: bigint;
  paidByMe: boolean;
  /** The caller's card installment it was sent from. */
  installment: { purchaseId: string; number: number } | null;
}

export interface ExportRecurringPayment {
  id: string;
  name: string;
  amount: bigint;
  accountId: string;
  categoryId: string;
  frequency: 'weekly' | 'monthly' | 'yearly';
  startDate: string;
  endDate: string | null;
  mode: 'automatic' | 'confirmation';
  status: 'active' | 'paused';
}

export interface ExportBudget {
  id: string;
  name: string;
  currency: Currency;
  amount: bigint;
  rollover: boolean;
  effectiveFrom: string;
  categoryIds: string[];
}

export interface ExportGoal {
  id: string;
  name: string;
  currency: Currency;
  targetAmount: bigint;
  targetDate: string | null;
  linkedAccountId: string | null;
  plannedAmount: bigint | null;
  plannedDay: number | null;
  entries: {
    kind: 'contribution' | 'withdrawal';
    amount: bigint;
    note: string | null;
    createdAt: Date;
  }[];
}

/** Everything one export holds besides its metadata, read for one user only (NFR-01). */
export interface ExportData {
  profile: ExportProfile;
  accounts: ExportAccount[];
  categories: ExportCategory[];
  movements: ExportMovement[];
  creditCards: ExportCreditCard[];
  statements: ExportStatement[];
  installmentPurchases: ExportInstallmentPurchase[];
  groupExpenses: ExportGroupExpense[];
  recurringPayments: ExportRecurringPayment[];
  budgets: ExportBudget[];
  goals: ExportGoal[];
}
