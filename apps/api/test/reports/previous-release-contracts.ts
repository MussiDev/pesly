/**
 * A frozen copy of the response schemas of the previous release (origin/main 100f1c9d), as the web
 * app of that release validates them: a tab or an installed app still running it reads the new API
 * during a rollout. Delete this file, and the fields marked "previous release" in packages/shared,
 * in the release after this one.
 */
import {
  ACCOUNT_CURRENCIES,
  exactIntegerStringSchema,
  localDateSchema,
  movementGroupLinkSchema,
  movementResponseSchema,
  rateTypeSchema,
} from '@pesly/shared';
import { z } from 'zod';

// ---- dashboard/dashboard.ts ----

const dashboardCurrencySchema = z.enum(ACCOUNT_CURRENCIES);

const DASHBOARD_MAX_BUDGETS = 3;
const DASHBOARD_MAX_UPCOMING = 20;
const DASHBOARD_MAX_ACTIONS = 20;
/** Bound of the whole-number percentages, so the JSON number stays exact. */
const DASHBOARD_PERCENT_LIMIT = 1_000_000;
const DASHBOARD_MAX_PERCENT_USED = 1_000;

const BUDGET_STATUSES = ['on_track', 'close', 'over'] as const;

const currencyAmountsSchema = z.object({
  ars: exactIntegerStringSchema,
  usd: exactIntegerStringSchema,
});

const percentChangeSchema = z
  .number()
  .int()
  .min(-DASHBOARD_PERCENT_LIMIT)
  .max(DASHBOARD_PERCENT_LIMIT)
  .nullable();

const sharePercentSchema = z.number().int().min(0).max(100);

/**
 * `ars` and `usd` are in their own currencies; `total` is in the display currency. Exactly one of
 * `total` and `reason` is set.
 */
const dashboardNetWorthSchema = z
  .object({
    ars: exactIntegerStringSchema,
    usd: exactIntegerStringSchema,
    total: exactIntegerStringSchema.nullable(),
    reason: z.literal('no_rate').nullable(),
    holdingsWithoutPrice: z.number().int().min(0),
    parts: z.object({
      accounts: currencyAmountsSchema,
      investments: currencyAmountsSchema,
      groups: currencyAmountsSchema,
      /** A positive amount that is subtracted. */
      installmentDebt: currencyAmountsSchema,
    }),
  })
  .refine((netWorth) => (netWorth.total === null) === (netWorth.reason !== null), {
    message: 'Exactly one of total and reason must be set',
  });

/**
 * The money the user can spend now: the active accounts marked "include in available". `ars` and
 * `usd` are in their own currencies; `total` is in the display currency. Exactly one of `total`
 * and `reason` is set, as in `netWorth`.
 */
const dashboardAvailableSchema = z
  .object({
    ars: exactIntegerStringSchema,
    usd: exactIntegerStringSchema,
    total: exactIntegerStringSchema.nullable(),
    reason: z.literal('no_rate').nullable(),
  })
  .refine((available) => (available.total === null) === (available.reason !== null), {
    message: 'Exactly one of total and reason must be set',
  });
/** Amounts per currency with their total in the display currency, shaped like `available`. */

const dashboardMonthSchema = z.object({
  from: localDateSchema,
  to: localDateSchema,
  expenses: exactIntegerStringSchema,
  income: exactIntegerStringSchema,
  net: exactIntegerStringSchema,
  change: z.object({
    expenses: percentChangeSchema,
    income: percentChangeSchema,
    net: percentChangeSchema,
  }),
  unconvertedShareCount: z.number().int().min(0),
  unconvertedInstallmentCount: z.number().int().min(0),
  /** Card amounts of this month's statements that still owe money, left out of the expenses. */
  pendingCard: z.object({
    amount: exactIntegerStringSchema,
    nextDueDate: localDateSchema.nullable(),
    unconvertedCount: z.number().int().min(0),
  }),
});

const dashboardCategorySchema = z.object({
  /** Null for the shares that match no personal category. */
  categoryId: z.uuid().nullable(),
  name: z.string().nullable(),
  defaultKey: z.string().nullable(),
  amount: exactIntegerStringSchema,
  sharePercent: sharePercentSchema,
});

const dashboardBudgetSchema = z.object({
  budgetId: z.uuid(),
  name: z.string(),
  currency: dashboardCurrencySchema,
  available: exactIntegerStringSchema,
  spent: exactIntegerStringSchema,
  percentUsed: z.number().int().min(0).max(DASHBOARD_MAX_PERCENT_USED),
  status: z.enum(BUDGET_STATUSES),
});

const dashboardUpcomingSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('recurring_payment'),
    /** Recorded by itself on its day, with nothing to confirm. */
    automatic: z.boolean(),
    paymentId: z.uuid(),
    date: localDateSchema,
    name: z.string(),
    currency: dashboardCurrencySchema,
    amount: exactIntegerStringSchema,
    /** It takes from the available money: not a savings account nor a credit card. */
    fromAvailable: z.boolean(),
  }),
  z.object({
    kind: z.literal('card_statement'),
    cardId: z.uuid(),
    statementId: z.uuid(),
    date: localDateSchema,
    name: z.string(),
    currency: dashboardCurrencySchema,
    amount: exactIntegerStringSchema,
    /** It takes from the available money: not a savings account nor a credit card. */
    fromAvailable: z.boolean(),
  }),
]);

const actionAmountsShape = {
  /** What is still to be paid, per currency. */
  owed: currencyAmountsSchema,
  fromAvailable: z.boolean(),
};

const dashboardActionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('overdue_occurrence'),
    dueDate: localDateSchema,
    name: z.string(),
    occurrenceId: z.uuid(),
    ...actionAmountsShape,
  }),
  z.object({
    kind: z.literal('pending_occurrence'),
    dueDate: localDateSchema,
    name: z.string(),
    occurrenceId: z.uuid(),
    ...actionAmountsShape,
  }),
  z.object({
    kind: z.literal('unpaid_statement'),
    dueDate: localDateSchema,
    name: z.string(),
    statementId: z.uuid(),
    cardId: z.uuid(),
    ...actionAmountsShape,
  }),
]);

const dashboardInsightSchema = z.object({
  categoryId: z.uuid().nullable(),
  name: z.string().nullable(),
  defaultKey: z.string().nullable(),
  amount: exactIntegerStringSchema,
  sharePercent: sharePercentSchema,
  changePercent: percentChangeSchema,
});

const dashboardFirstStepsSchema = z.object({
  hasAccount: z.boolean(),
  hasMovement: z.boolean(),
  show: z.boolean(),
});

const dashboardResponseSchema = z.object({
  currency: dashboardCurrencySchema,
  today: localDateSchema,
  netWorth: dashboardNetWorthSchema,
  available: dashboardAvailableSchema,
  month: dashboardMonthSchema,
  categories: z.array(dashboardCategorySchema),
  budgets: z.array(dashboardBudgetSchema).max(DASHBOARD_MAX_BUDGETS),
  upcoming: z.array(dashboardUpcomingSchema).max(DASHBOARD_MAX_UPCOMING),
  actions: z.array(dashboardActionSchema).max(DASHBOARD_MAX_ACTIONS),
  /**
   * What leaves the available money within 7 days: overdue and due payments and card statements,
   * counted before the two lists are cut.
   */
  dueSoon: dashboardAvailableSchema,
  /** The value of the portfolios today, already part of `netWorth`. */
  investments: dashboardAvailableSchema,
  /** The stored sell rate every conversion used, ARS per USD scaled by 10,000. */
  rate: z.object({ type: rateTypeSchema, value: exactIntegerStringSchema }).nullable(),
  groups: z.object({
    owedToYou: currencyAmountsSchema,
    youOwe: currencyAmountsSchema,
  }),
  insight: dashboardInsightSchema.nullable(),
  firstSteps: dashboardFirstStepsSchema,
});

// ---- reports/report.ts ----
const reportCurrencySchema = z.enum(ACCOUNT_CURRENCIES);

/** `YYYY-MM`, month 01 to 12. */
const reportMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const expensesByCategoryRowSchema = z.object({
  /** Null for the shares that match no personal category. */
  categoryId: z.uuid().nullable(),
  name: z.string().nullable(),
  defaultKey: z.string().nullable(),
  amount: exactIntegerStringSchema,
});

const expensesByCategoryResponseSchema = z.object({
  currency: reportCurrencySchema,
  from: localDateSchema,
  to: localDateSchema,
  total: exactIntegerStringSchema,
  categories: z.array(expensesByCategoryRowSchema),
  unconvertedShareCount: z.number().int().min(0),
  unconvertedInstallmentCount: z.number().int().min(0),
});

const incomeExpensesMonthSchema = z.object({
  month: reportMonthSchema,
  income: exactIntegerStringSchema,
  expenses: exactIntegerStringSchema,
});

const incomeExpensesResponseSchema = z.object({
  currency: reportCurrencySchema,
  from: localDateSchema,
  to: localDateSchema,
  months: z.array(incomeExpensesMonthSchema),
  unconvertedShareCount: z.number().int().min(0),
  unconvertedInstallmentCount: z.number().int().min(0),
});

// ---- reports/category-detail.ts ----
/**
 * What the month counts for a category, as the dashboard does: a movement by its day, a card
 * purchase and an installment by the month their statement is due, and the caller's share of a
 * group expense instead of the payment.
 */
const CATEGORY_DETAIL_SOURCES = ['movement', 'cardPurchase', 'installment', 'share'] as const;

const categoryDetailItemSchema = z.object({
  /** Unique within the response. */
  key: z.string(),
  source: z.enum(CATEGORY_DETAIL_SOURCES),
  /** The movement's or the group expense's day, or the purchase day of an installment. */
  day: localDateSchema,
  /** `YYYY-MM-DD` the statement is due, for a card purchase or an installment. */
  dueDate: localDateSchema.nullable(),
  /** The movement or purchase note, or the group expense description. */
  label: z.string().nullable(),
  /** The item's own category (a subcategory or the category itself); null for a share. */
  category: z
    .object({ id: z.uuid(), name: z.string().nullable(), defaultKey: z.string().nullable() })
    .nullable(),
  currency: reportCurrencySchema,
  /** In `currency`. */
  originalAmount: exactIntegerStringSchema,
  /** In the display currency; null when it needs a rate there is not. */
  amount: exactIntegerStringSchema.nullable(),
  /** The movement to open, for a movement or a card purchase. */
  movementId: z.uuid().nullable(),
  /** The card, for an installment. */
  cardId: z.uuid().nullable(),
  installment: z.object({ number: z.number().int(), count: z.number().int() }).nullable(),
  /** The group, for a share. */
  group: z.object({ id: z.uuid(), name: z.string() }).nullable(),
});

const categoryDetailResponseSchema = z.object({
  currency: reportCurrencySchema,
  month: z.string(),
  categoryId: z.uuid(),
  name: z.string().nullable(),
  defaultKey: z.string().nullable(),
  /** The figure the dashboard shows for the category in the month. */
  total: exactIntegerStringSchema,
  /** Newest first. */
  items: z.array(categoryDetailItemSchema),
  unconvertedShareCount: z.number().int().min(0),
  unconvertedInstallmentCount: z.number().int().min(0),
});

export {
  categoryDetailResponseSchema,
  dashboardResponseSchema,
  expensesByCategoryResponseSchema,
  incomeExpensesResponseSchema,
};

export const listMovementsResponseSchema = z.object({
  // The movement shape itself did not change in this release.
  items: z.array(movementResponseSchema),
  total: z.number().int().min(0),
  limit: z.number().int().min(1),
  offset: z.number().int().min(0),
  groupLinks: z.record(z.uuid(), movementGroupLinkSchema),
});
