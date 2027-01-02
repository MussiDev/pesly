import { z } from 'zod';
import { accountCurrencySchema, accountTypeSchema } from '../accounts/account';
import { LANGUAGE_VALUES } from '../auth/sign-in';
import { categoryKindSchema } from '../categories/category';
import { scaledRateStringSchema } from '../exchange-rates/exchange-rate';
import { minorUnitsStringSchema } from '../money';
import { movementTypeSchema } from '../movements/movement';
import { DISPLAY_CURRENCY_VALUES } from '../profile/profile';
import { addMonths, monthsBetween } from '../reports/report-range';
import { rateTypeSchema } from '../rate-types';
import { frequencySchema } from '../recurring/recurring-payment';

/** The periods the export offers, in whole months before the current one (FEAT-018 FR-01). */
export const DATA_EXPORT_MONTHS = [1, 3, 6, 12] as const;
export type DataExportMonths = (typeof DATA_EXPORT_MONTHS)[number];
export const DATA_EXPORT_DEFAULT_MONTHS: DataExportMonths = 3;

export const DATA_EXPORT_FORMAT = 'pesly-export';
export const DATA_EXPORT_VERSION = 1;

/** Calendar months a chosen range may touch. */
export const DATA_EXPORT_MAX_MONTHS = 24;

export const DATA_EXPORT_SECTIONS = [
  'accounts',
  'categories',
  'movements',
  'creditCards',
  'statements',
  'installmentPurchases',
  'groupExpenses',
  'recurringPayments',
  'budgets',
  'goals',
] as const;
export type DataExportSection = (typeof DATA_EXPORT_SECTIONS)[number];

export const DATA_EXPORT_FILE_FORMATS = ['json', 'csv', 'xlsx'] as const;
export type DataExportFileFormat = (typeof DATA_EXPORT_FILE_FORMATS)[number];

function isExportRange(from: string, to: string): boolean {
  return from <= to && monthsBetween(from, to) <= DATA_EXPORT_MAX_MONTHS;
}

/** A period in whole months or, given both ends, exactly the days from `from` to `to`. */
export const dataExportQuerySchema = z
  .strictObject({
    months: z
      .enum(DATA_EXPORT_MONTHS.map(String) as ['1', '3', '6', '12'])
      .default(String(DATA_EXPORT_DEFAULT_MONTHS) as '3')
      .transform((value) => Number(value) as DataExportMonths),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine(
    ({ from, to }) =>
      from === undefined || to === undefined ? from === to : isExportRange(from, to),
    { path: ['from'], message: 'must be a range of at most 24 months' },
  );
export type DataExportQuery = z.input<typeof dataExportQuerySchema>;

const isoDate = z.iso.date();
const isoInstant = z.iso.datetime();
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const exportedAccountSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  type: accountTypeSchema,
  currency: accountCurrencySchema,
  openingBalance: minorUnitsStringSchema,
  archived: z.boolean(),
});

export const exportedCategorySchema = z.object({
  id: z.uuid(),
  kind: categoryKindSchema,
  parentId: z.uuid().nullable(),
  /** Null for a default category the user never renamed: `defaultKey` names it then. */
  name: z.string().nullable(),
  defaultKey: z.string().nullable(),
  archived: z.boolean(),
});

export const exportedMovementSchema = z.object({
  id: z.uuid(),
  type: movementTypeSchema,
  occurredAt: isoInstant,
  accountId: z.uuid(),
  currency: accountCurrencySchema,
  categoryId: z.uuid().nullable(),
  amount: minorUnitsStringSchema,
  destinationAccountId: z.uuid().nullable(),
  destinationAmount: minorUnitsStringSchema.nullable(),
  rate: scaledRateStringSchema.nullable(),
  rateType: rateTypeSchema.nullable(),
  note: z.string().nullable(),
  tags: z.array(z.string()),
  /** True when the movement is the payer's side of a group expense: its share counts instead. */
  groupExpensePayment: z.boolean(),
});

export const exportedCreditCardSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  closingDay: z.number().int(),
  dueDay: z.number().int(),
  arsAccountId: z.uuid(),
  usdAccountId: z.uuid(),
});

export const exportedStatementSchema = z.object({
  cardId: z.uuid(),
  period,
  closingDate: isoDate,
  dueDate: isoDate,
});

export const exportedInstallmentPurchaseSchema = z.object({
  id: z.uuid(),
  cardId: z.uuid(),
  categoryId: z.uuid(),
  currency: accountCurrencySchema,
  totalAmount: minorUnitsStringSchema,
  installmentCount: z.number().int(),
  purchasedOn: isoDate,
  note: z.string().nullable(),
  cancelled: z.boolean(),
  installments: z.array(
    z.object({ number: z.number().int(), period, amount: minorUnitsStringSchema }),
  ),
});

export const exportedGroupExpenseSchema = z.object({
  id: z.uuid(),
  groupId: z.uuid(),
  groupName: z.string(),
  occurredAt: isoInstant,
  description: z.string(),
  categoryName: z.string().nullable(),
  categoryDefaultKey: z.string().nullable(),
  currency: accountCurrencySchema,
  amount: minorUnitsStringSchema,
  /** The user's own share; "0" when they paid but have no share. */
  myShare: minorUnitsStringSchema,
  paidByMe: z.boolean(),
  /** The caller's card installment it was sent from. Absent on any other expense. */
  installment: z.object({ purchaseId: z.string(), number: z.number().int().min(1) }).optional(),
});

export const exportedRecurringPaymentSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  amount: minorUnitsStringSchema,
  accountId: z.uuid(),
  categoryId: z.uuid(),
  frequency: frequencySchema,
  startDate: isoDate,
  endDate: isoDate.nullable(),
  mode: z.enum(['automatic', 'confirmation']),
  status: z.enum(['active', 'paused']),
});

export const exportedBudgetSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  currency: accountCurrencySchema,
  amount: minorUnitsStringSchema,
  rollover: z.boolean(),
  effectiveFrom: isoDate,
  categoryIds: z.array(z.uuid()),
});

export const exportedGoalSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  currency: accountCurrencySchema,
  targetAmount: minorUnitsStringSchema,
  targetDate: isoDate.nullable(),
  /** Set when the goal follows an account's balance instead of its own entries. */
  linkedAccountId: z.uuid().nullable(),
  plannedAmount: minorUnitsStringSchema.nullable(),
  plannedDay: z.number().int().nullable(),
  entries: z.array(
    z.object({
      kind: z.enum(['contribution', 'withdrawal']),
      amount: minorUnitsStringSchema,
      note: z.string().nullable(),
      createdAt: isoInstant,
    }),
  ),
});

export const dataExportResponseSchema = z.object({
  format: z.literal(DATA_EXPORT_FORMAT),
  version: z.literal(DATA_EXPORT_VERSION),
  generatedAt: isoInstant,
  timeZone: z.string(),
  /** First day of the period and today, both in `timeZone`. */
  from: isoDate,
  to: isoDate,
  /** Null when the period was given as two dates. */
  months: z.number().int().nullable(),
  units: z.object({
    amounts: z.literal('minor units (cents) as integer strings'),
    rates: z.literal('ARS per USD scaled by 10,000 as integer strings'),
  }),
  profile: z.object({
    displayName: z.string().nullable(),
    language: z.enum(LANGUAGE_VALUES),
    timeZone: z.string(),
    displayCurrency: z.enum(DISPLAY_CURRENCY_VALUES),
    defaultRateType: rateTypeSchema,
  }),
  accounts: z.array(exportedAccountSchema),
  categories: z.array(exportedCategorySchema),
  movements: z.array(exportedMovementSchema),
  creditCards: z.array(exportedCreditCardSchema),
  statements: z.array(exportedStatementSchema),
  installmentPurchases: z.array(exportedInstallmentPurchaseSchema),
  groupExpenses: z.array(exportedGroupExpenseSchema),
  recurringPayments: z.array(exportedRecurringPaymentSchema),
  budgets: z.array(exportedBudgetSchema),
  // Left out by an API older than this section.
  goals: z.array(exportedGoalSchema).default([]),
});
export type DataExportResponse = z.infer<typeof dataExportResponseSchema>;

/** `POST /data-export/recent`: what was just downloaded, never the file. */
export const recordDataExportRequestSchema = z
  .object({
    from: isoDate,
    to: isoDate,
    sections: z
      .array(z.enum(DATA_EXPORT_SECTIONS))
      .min(1)
      .refine((sections) => new Set(sections).size === sections.length, {
        message: 'must not repeat a section',
      }),
    format: z.enum(DATA_EXPORT_FILE_FORMATS),
  })
  .refine(({ from, to }) => isExportRange(from, to), {
    path: ['from'],
    message: 'must be a range of at most 24 months',
  });
export type RecordDataExportRequest = z.infer<typeof recordDataExportRequestSchema>;

export const recentDataExportSchema = z.object({
  id: z.uuid(),
  from: isoDate,
  to: isoDate,
  sections: z.array(z.enum(DATA_EXPORT_SECTIONS)),
  format: z.enum(DATA_EXPORT_FILE_FORMATS),
  createdAt: isoInstant,
});
export type RecentDataExport = z.infer<typeof recentDataExportSchema>;

/** `GET /data-export/recent`: the newest first. */
export const RECENT_DATA_EXPORTS_LIMIT = 10;
export const recentDataExportsResponseSchema = z.object({
  exports: z.array(recentDataExportSchema),
});
export type RecentDataExportsResponse = z.infer<typeof recentDataExportsResponseSchema>;

/** `pesly-export-YYYY-MM-DD.json` (FR-06). */
export function dataExportFileName(today: string): string {
  return `pesly-export-${today}.json`;
}

/**
 * The first day of the export period: the first of the month `months` months before the month of
 * `today` (`YYYY-MM-DD`), so the current month so far plus `months` whole months (FR-02).
 */
export function dataExportStart(today: string, months: number): string {
  return `${addMonths(today.slice(0, 7), -months)}-01`;
}
