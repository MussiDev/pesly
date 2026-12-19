import { z } from 'zod';
import { accountCurrencySchema, accountTypeSchema } from '../accounts/account';
import { LANGUAGE_VALUES } from '../auth/sign-in';
import { categoryKindSchema } from '../categories/category';
import { scaledRateStringSchema } from '../exchange-rates/exchange-rate';
import { minorUnitsStringSchema } from '../money';
import { movementTypeSchema } from '../movements/movement';
import { DISPLAY_CURRENCY_VALUES } from '../profile/profile';
import { addMonths } from '../reports/report-range';
import { rateTypeSchema } from '../rate-types';
import { frequencySchema } from '../recurring/recurring-payment';

/** The periods the export offers, in whole months before the current one (FEAT-018 FR-01). */
export const DATA_EXPORT_MONTHS = [1, 3, 6, 12] as const;
export type DataExportMonths = (typeof DATA_EXPORT_MONTHS)[number];
export const DATA_EXPORT_DEFAULT_MONTHS: DataExportMonths = 3;

export const DATA_EXPORT_FORMAT = 'pesly-export';
export const DATA_EXPORT_VERSION = 1;

export const dataExportQuerySchema = z.strictObject({
  months: z
    .enum(DATA_EXPORT_MONTHS.map(String) as ['1', '3', '6', '12'])
    .default(String(DATA_EXPORT_DEFAULT_MONTHS) as '3')
    .transform((value) => Number(value) as DataExportMonths),
});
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

export const dataExportResponseSchema = z.object({
  format: z.literal(DATA_EXPORT_FORMAT),
  version: z.literal(DATA_EXPORT_VERSION),
  generatedAt: isoInstant,
  timeZone: z.string(),
  /** First day of the period and today, both in `timeZone`. */
  from: isoDate,
  to: isoDate,
  months: z.number().int(),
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
});
export type DataExportResponse = z.infer<typeof dataExportResponseSchema>;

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
