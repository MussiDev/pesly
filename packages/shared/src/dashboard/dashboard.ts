import { groupAmountsSchema } from '../groups/group-amounts';
import { z } from 'zod';
import { ACCOUNT_CURRENCIES } from '../accounts/account';
import { exactIntegerStringSchema } from '../money';
import { localDateSchema } from '../movements/movement-filters';
import { rateTypeSchema } from '../rate-types';

const dashboardCurrencySchema = z.enum(ACCOUNT_CURRENCIES);

export const DASHBOARD_MAX_BUDGETS = 3;
export const DASHBOARD_MAX_UPCOMING = 20;
export const DASHBOARD_MAX_ACTIONS = 20;
/** Bound of the whole-number percentages, so the JSON number stays exact. */
export const DASHBOARD_PERCENT_LIMIT = 1_000_000;
export const DASHBOARD_MAX_PERCENT_USED = 1_000;

export const BUDGET_STATUSES = ['on_track', 'close', 'over'] as const;
export const ACTION_KINDS = [
  'overdue_occurrence',
  'pending_occurrence',
  'unpaid_statement',
] as const;

/** `GET /dashboard` takes no parameter at all. */
export const dashboardQuerySchema = z.strictObject({});
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

const currencyAmountsSchema = z.object({
  ars: exactIntegerStringSchema,
  usd: exactIntegerStringSchema,
});
export type DashboardCurrencyAmounts = z.infer<typeof currencyAmountsSchema>;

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
export const dashboardNetWorthSchema = z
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
export type DashboardNetWorth = z.infer<typeof dashboardNetWorthSchema>;

/**
 * The money the user can spend now: the active accounts marked "include in available". `ars` and
 * `usd` are in their own currencies; `total` is in the display currency. Exactly one of `total`
 * and `reason` is set, as in `netWorth`.
 */
export const dashboardAvailableSchema = z
  .object({
    ars: exactIntegerStringSchema,
    usd: exactIntegerStringSchema,
    total: exactIntegerStringSchema.nullable(),
    reason: z.literal('no_rate').nullable(),
  })
  .refine((available) => (available.total === null) === (available.reason !== null), {
    message: 'Exactly one of total and reason must be set',
  });
export type DashboardAvailable = z.infer<typeof dashboardAvailableSchema>;
/** Amounts per currency with their total in the display currency, shaped like `available`. */
export type DashboardConvertedAmounts = DashboardAvailable;

export const dashboardMonthSchema = z.object({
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
  /** Absent in the previous release. */
  unconvertedRefundCount: z.number().int().min(0).default(0),
  /**
   * What the groups add to the month. `income`, `net` and their changes above leave it out, for the
   * previous release; these changes include it. Absent when neither month has any.
   */
  groups: groupAmountsSchema
    .extend({
      change: z.object({ income: percentChangeSchema, net: percentChangeSchema }),
      unconvertedCount: z.number().int().min(0),
    })
    .optional(),
  /** Still owed on the card statements due this month: money to pay, not spending (P-08). */
  pendingCard: z.object({
    /** Null when the answer is from the previous release, which did not send it. */
    amounts: currencyAmountsSchema.nullable().default(null),
    nextDueDate: localDateSchema.nullable(),
    // Previous release: its web app requires both and hides its box at zero, so the API sends
    // zero instead of an amount that app would explain with the old rule. Remove next release.
    amount: exactIntegerStringSchema.default('0'),
    unconvertedCount: z.number().int().min(0).default(0),
  }),
});
export type DashboardMonth = z.infer<typeof dashboardMonthSchema>;

export const dashboardCategorySchema = z.object({
  /** Null for what has no personal category: unmatched shares and card refunds. */
  categoryId: z.uuid().nullable(),
  name: z.string().nullable(),
  defaultKey: z.string().nullable(),
  amount: exactIntegerStringSchema,
  sharePercent: sharePercentSchema,
});
export type DashboardCategory = z.infer<typeof dashboardCategorySchema>;

export const dashboardBudgetSchema = z.object({
  budgetId: z.uuid(),
  name: z.string(),
  currency: dashboardCurrencySchema,
  available: exactIntegerStringSchema,
  spent: exactIntegerStringSchema,
  percentUsed: z.number().int().min(0).max(DASHBOARD_MAX_PERCENT_USED),
  status: z.enum(BUDGET_STATUSES),
});
export type DashboardBudget = z.infer<typeof dashboardBudgetSchema>;

export const dashboardUpcomingSchema = z.discriminatedUnion('kind', [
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
export type DashboardUpcoming = z.infer<typeof dashboardUpcomingSchema>;

const actionAmountsShape = {
  /** What is still to be paid, per currency. */
  owed: currencyAmountsSchema,
  fromAvailable: z.boolean(),
};

export const dashboardActionSchema = z.discriminatedUnion('kind', [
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
export type DashboardAction = z.infer<typeof dashboardActionSchema>;

export const dashboardInsightSchema = z.object({
  categoryId: z.uuid().nullable(),
  name: z.string().nullable(),
  defaultKey: z.string().nullable(),
  amount: exactIntegerStringSchema,
  sharePercent: sharePercentSchema,
  changePercent: percentChangeSchema,
});
export type DashboardInsight = z.infer<typeof dashboardInsightSchema>;

export const dashboardFirstStepsSchema = z.object({
  hasAccount: z.boolean(),
  hasMovement: z.boolean(),
  show: z.boolean(),
});
export type DashboardFirstSteps = z.infer<typeof dashboardFirstStepsSchema>;

export const dashboardResponseSchema = z.object({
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
export type DashboardResponse = z.infer<typeof dashboardResponseSchema>;
