import { z } from 'zod';
import {
  ACCOUNT_NAME_MAX_LENGTH,
  accountCurrencySchema,
  boundedNameSchema,
} from '../accounts/account';
import {
  movementAmountSchema,
  movementGroupLinkSchema,
  movementNoteSchema,
  movementRateRequestSchema,
  occurredAtSchema,
} from '../movements/movement';
import { exactIntegerStringSchema } from '../money';
import { INSTALLMENTS_MAX, INSTALLMENTS_MIN } from '../money/split-installments';
import { isCalendarDate } from './statement-cycle';
import { statementPaymentsSchema } from './statement-payment';

/** Suffixes of the two linked accounts; their names are "<card name> ARS" and "<card name> USD". */
export const LINKED_ACCOUNT_SUFFIXES = { ARS: ' ARS', USD: ' USD' } as const;

/** Leaves room for the " ARS" or " USD" suffix inside an account name (user decision D3). */
export const CARD_NAME_MAX_LENGTH = ACCOUNT_NAME_MAX_LENGTH - LINKED_ACCOUNT_SUFFIXES.ARS.length;

export const cardNameSchema = boundedNameSchema(CARD_NAME_MAX_LENGTH);

export const dayOfMonthSchema = z.number().int().min(1).max(31);

export const calendarDateSchema = z
  .string()
  .refine(isCalendarDate, { message: 'Must be a real date in YYYY-MM-DD format' });

export const STATEMENT_STATUSES = ['open', 'closed'] as const;
export const statementStatusSchema = z.enum(STATEMENT_STATUSES);
export type StatementStatus = z.infer<typeof statementStatusSchema>;

/** Days before a statement's due date to remind the user; 0 means on the due date itself. */
export const CARD_REMINDER_DAYS_MIN = 0;
export const CARD_REMINDER_DAYS_MAX = 30;
export const CARD_REMINDER_DAYS_DEFAULT = 3;

export const cardReminderDaysSchema = z
  .number()
  .int()
  .min(CARD_REMINDER_DAYS_MIN)
  .max(CARD_REMINDER_DAYS_MAX);

/** Who runs the card. It only names it: nothing is charged through a network. */
export const CARD_NETWORKS = ['visa', 'mastercard', 'amex', 'cabal', 'naranja', 'other'] as const;
export const cardNetworkSchema = z.enum(CARD_NETWORKS);
export type CardNetwork = z.infer<typeof cardNetworkSchema>;

/** The last four digits, to tell two cards apart. The whole number is never asked for or kept. */
export const cardLastFourSchema = z
  .string()
  .regex(/^\d{4}$/, 'Must be the last four digits of the card');

/** What the person writes down from their card: its limit is in pesos, in minor units. */
const cardPlasticShape = {
  lastFour: cardLastFourSchema.nullable().optional(),
  network: cardNetworkSchema.nullable().optional(),
  creditLimit: movementAmountSchema.nullable().optional(),
};

const atLeastOne = (value: object): boolean => Object.keys(value).length > 0;

/** `POST /credit-cards`. An absent `reminderDays` means the default, applied by the server. */
export const createCreditCardRequestSchema = z.strictObject({
  name: cardNameSchema,
  closingDay: dayOfMonthSchema,
  dueDay: dayOfMonthSchema,
  reminderDays: cardReminderDaysSchema.optional(),
  ...cardPlasticShape,
});

export type CreateCreditCardRequest = z.infer<typeof createCreditCardRequestSchema>;

/**
 * `PATCH /credit-cards/:id`: the default days, the reminder days (user decision D4) and what is
 * written on the card. `null` clears a value.
 */
export const updateCreditCardRequestSchema = z
  .strictObject({
    closingDay: dayOfMonthSchema.optional(),
    dueDay: dayOfMonthSchema.optional(),
    reminderDays: cardReminderDaysSchema.optional(),
    ...cardPlasticShape,
  })
  .refine(atLeastOne, { message: 'At least one field is required' });

export type UpdateCreditCardRequest = z.infer<typeof updateCreditCardRequestSchema>;

/** `PATCH /credit-cards/:id/statements/:statementId`. */
export const updateStatementRequestSchema = z
  .strictObject({
    closingDate: calendarDateSchema.optional(),
    dueDate: calendarDateSchema.optional(),
  })
  .refine(atLeastOne, { message: 'At least one date is required' });

export type UpdateStatementRequest = z.infer<typeof updateStatementRequestSchema>;

/**
 * `PUT /credit-cards/:id/debit-accounts`: replaces the whole setting. Both keys are required and
 * `null` means "no automatic debit in that currency", so a forgotten key is an error, not an unlink.
 */
export const setDebitAccountsRequestSchema = z.strictObject({
  debitArsAccountId: z.uuid().nullable(),
  debitUsdAccountId: z.uuid().nullable(),
});

export type SetDebitAccountsRequest = z.infer<typeof setDebitAccountsRequestSchema>;

export const creditCardIdParamsSchema = z.object({ id: z.uuid() });

export type CreditCardIdParams = z.infer<typeof creditCardIdParamsSchema>;

export const statementParamsSchema = z.object({ id: z.uuid(), statementId: z.uuid() });

export type StatementParams = z.infer<typeof statementParamsSchema>;

export const creditCardResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  closingDay: dayOfMonthSchema,
  dueDay: dayOfMonthSchema,
  arsAccountId: z.string(),
  usdAccountId: z.string(),
  /** Account debited automatically on the due date, per currency; `null` means no automatic debit. */
  debitArsAccountId: z.string().nullable(),
  debitUsdAccountId: z.string().nullable(),
  reminderDays: cardReminderDaysSchema,
  /** The three are absent in the previous release. */
  lastFour: cardLastFourSchema.nullable().optional(),
  network: cardNetworkSchema.nullable().optional(),
  creditLimit: exactIntegerStringSchema.nullable().optional(),
  createdAt: z.iso.datetime(),
});

export type CreditCardResponse = z.infer<typeof creditCardResponseSchema>;

export const listCreditCardsResponseSchema = z.object({
  items: z.array(creditCardResponseSchema),
});

export type ListCreditCardsResponse = z.infer<typeof listCreditCardsResponseSchema>;

/**
 * `POST /credit-cards/:id/expenses`: an expense request without `accountId` (the server picks the
 * card's linked account of `currency`), `type`, `tags` and the device `id`.
 */
export const createCardExpenseRequestSchema = z.strictObject({
  currency: accountCurrencySchema,
  categoryId: z.uuid(),
  amount: movementAmountSchema,
  occurredAt: occurredAtSchema,
  note: movementNoteSchema.optional(),
  rate: movementRateRequestSchema,
});

export type CreateCardExpenseRequest = z.infer<typeof createCardExpenseRequestSchema>;

export const cardExpenseResponseSchema = z.object({
  movementId: z.string(),
  accountId: z.string(),
  currency: accountCurrencySchema,
  amount: z.string(),
  occurredAt: z.iso.datetime(),
  statementId: z.string().nullable(),
});

export type CardExpenseResponse = z.infer<typeof cardExpenseResponseSchema>;

/** Sum of the purchases assigned to a statement, per currency, in minor units; never stored. */
export const statementTotalsSchema = z.record(accountCurrencySchema, exactIntegerStringSchema);

export type StatementTotals = z.infer<typeof statementTotalsSchema>;

export const installmentCountSchema = z.number().int().min(INSTALLMENTS_MIN).max(INSTALLMENTS_MAX);

/** One installment as listed inside a statement (DISC-001-10c FR-06). */
export const installmentNumberSchema = z.number().int().min(1).max(INSTALLMENTS_MAX);

/** The group expense a card purchase or installment was sent to. */
export const installmentGroupPartSchema = z.object({
  groupId: z.string(),
  groupName: z.string(),
  expenseId: z.string(),
  /** What the other members owe of it. */
  othersAmount: exactIntegerStringSchema,
});

export type InstallmentGroupPart = z.infer<typeof installmentGroupPartSchema>;

export const statementInstallmentSchema = z.object({
  purchaseId: z.string(),
  number: installmentNumberSchema,
  count: installmentCountSchema,
  amount: z.string(),
  currency: z.enum(['ARS', 'USD']),
  categoryId: z.string(),
  /** What was bought and when; an older API omits both. */
  note: z.string().nullable().optional(),
  purchasedOn: calendarDateSchema.optional(),
  /** `null` while it is only the owner's. Absent when the API cannot send installments to a group. */
  groupPart: installmentGroupPartSchema.nullable().optional(),
});

export type StatementInstallment = z.infer<typeof statementInstallmentSchema>;

/** One movement that paid part of a statement in one currency (FR-02). */
export const appliedPaymentSchema = z.object({
  movementId: z.string(),
  /** `settled` marked the statement as paid without taking money from any account. */
  kind: z.enum(['transfer', 'exchange', 'settled']),
  currency: z.enum(['ARS', 'USD']),
  /** What the card received with this movement. */
  amount: exactIntegerStringSchema,
  /** The part of it that covers this statement. */
  applied: exactIntegerStringSchema,
  sourceAccountId: z.string().nullable(),
  /** What left the source account, in its currency. */
  sourceAmount: exactIntegerStringSchema.nullable(),
  occurredAt: z.iso.datetime(),
  /** The months (`YYYY-MM`) of the other statements this movement also covers. */
  alsoCovers: z.array(z.string()),
});

export type AppliedPayment = z.infer<typeof appliedPaymentSchema>;

export const statementResponseSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  closingDate: calendarDateSchema,
  dueDate: calendarDateSchema,
  status: statementStatusSchema,
  totals: statementTotalsSchema,
  installments: z.array(statementInstallmentSchema),
  /** Paid amount and status per currency; `null` while the statement is open (spec D3). */
  payments: statementPaymentsSchema.nullable(),
  /** Only in the statement list, on closed statements with payments; an older API omits it. */
  appliedPayments: z.array(appliedPaymentSchema).optional(),
});

export type StatementResponse = z.infer<typeof statementResponseSchema>;

export const listStatementsResponseSchema = z.object({
  items: z.array(statementResponseSchema),
});

export type ListStatementsResponse = z.infer<typeof listStatementsResponseSchema>;

/**
 * One movement billed on a statement: a purchase in one payment, or a refund that lowers the total.
 * The installments of the statement are not here: the statement itself lists them.
 */
export const statementExpenseSchema = z.object({
  movementId: z.string(),
  kind: z.enum(['purchase', 'refund']),
  currency: z.enum(['ARS', 'USD']),
  /** Always positive; a refund is told by its kind. */
  amount: exactIntegerStringSchema,
  /** The day of the movement in the user's time zone. */
  day: calendarDateSchema,
  note: z.string().nullable(),
  categoryId: z.string().nullable(),
  /** The group expense it was sent to; `null` while it is only the owner's. */
  groupExpense: movementGroupLinkSchema.nullable(),
  /**
   * The same expense with what the others owe, when that part leaves the spending of the owner once
   * the statement is paid. Absent in the previous release.
   */
  groupPart: installmentGroupPartSchema.nullable().optional(),
});

export type StatementExpense = z.infer<typeof statementExpenseSchema>;

export const listStatementExpensesResponseSchema = z.object({
  items: z.array(statementExpenseSchema),
});

export type ListStatementExpensesResponse = z.infer<typeof listStatementExpensesResponseSchema>;
