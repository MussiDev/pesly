import { z } from 'zod';
import { accountCurrencySchema } from '../accounts/account';
import { movementAmountSchema } from '../movements/movement';
import { calendarDateSchema, installmentCountSchema, installmentNumberSchema } from './credit-card';

/** The most lines one statement import carries (a statement is far below it). */
export const STATEMENT_IMPORT_MAX_LINES = 300;
export const STATEMENT_IMPORT_DESCRIPTION_MAX_LENGTH = 200;
export const STATEMENT_IMPORT_VOUCHER_MAX_LENGTH = 40;

/**
 * What an imported line becomes: a `refund` lowers the statement total and the card's debt, and its
 * amount travels positive. `payment` lines of a statement are never imported.
 */
export const STATEMENT_IMPORT_LINE_KINDS = ['purchase', 'fee', 'refund'] as const;

export const statementImportLineSchema = z
  .strictObject({
    date: calendarDateSchema,
    description: z.string().trim().min(1).max(STATEMENT_IMPORT_DESCRIPTION_MAX_LENGTH),
    voucher: z.string().trim().min(1).max(STATEMENT_IMPORT_VOUCHER_MAX_LENGTH).nullable(),
    currency: accountCurrencySchema,
    /** The amount of this statement's installment (or of the whole purchase), minor units. */
    amount: movementAmountSchema,
    installmentNumber: installmentNumberSchema.nullable(),
    installmentCount: installmentCountSchema.nullable(),
    kind: z.enum(STATEMENT_IMPORT_LINE_KINDS),
    /** This line's own category (FEAT-016); the import's category when absent. */
    categoryId: z.uuid().optional(),
    /**
     * The expense or installment purchase already on the card that this line is: it is placed on the
     * imported statement instead of creating a second one.
     */
    matchId: z.uuid().optional(),
  })
  .refine((line) => (line.installmentNumber === null) === (line.installmentCount === null), {
    path: ['installmentCount'],
    message: 'The installment number and count come together',
  })
  .refine(
    (line) =>
      line.installmentNumber === null ||
      (line.installmentCount !== null && line.installmentNumber <= line.installmentCount),
    { path: ['installmentNumber'], message: 'The installment number exceeds the count' },
  )
  .refine((line) => line.kind === 'purchase' || line.installmentCount === null, {
    path: ['kind'],
    message: 'Only a purchase can be paid in installments',
  })
  .refine((line) => line.kind !== 'refund' || line.matchId === undefined, {
    path: ['matchId'],
    message: 'A refund matches no purchase',
  });

export type StatementImportLine = z.infer<typeof statementImportLineSchema>;

/** Whether importing the line stores an expense, which is what needs a category. */
export function lineNeedsCategory(line: { kind: string; matchId?: string | undefined }): boolean {
  return line.kind !== 'refund' && line.matchId === undefined;
}

/**
 * `POST /credit-cards/:id/statement-imports`: the lines of one statement. Each line takes its own
 * category or, without one, the import's category (FEAT-016).
 */
export const createStatementImportRequestSchema = z
  .strictObject({
    /** The closing date of the imported statement: it picks the statement the lines land on. */
    closingDate: calendarDateSchema,
    /** Its due date; the statement of the card takes both dates of the file. */
    dueDate: calendarDateSchema.optional(),
    /** The category of the lines that carry none; required only when such a line exists. */
    categoryId: z.uuid().optional(),
    lines: z.array(statementImportLineSchema).min(1).max(STATEMENT_IMPORT_MAX_LINES),
  })
  .refine(
    (body) =>
      body.categoryId !== undefined ||
      body.lines.every((line) => line.categoryId !== undefined || !lineNeedsCategory(line)),
    { path: ['categoryId'], message: 'A line without a category needs the import category' },
  )
  .refine((body) => body.dueDate === undefined || body.dueDate > body.closingDate, {
    path: ['dueDate'],
    message: 'The due date must be after the closing date',
  });

export type CreateStatementImportRequest = z.infer<typeof createStatementImportRequestSchema>;

export const statementImportResponseSchema = z.object({
  created: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  createdExpenses: z.number().int().nonnegative(),
  createdInstallmentPurchases: z.number().int().nonnegative(),
  createdRefunds: z.number().int().nonnegative(),
  /** Lines that were already on the card and are now on this statement. */
  linked: z.number().int().nonnegative(),
});

export type StatementImportResponse = z.infer<typeof statementImportResponseSchema>;

/** `POST /credit-cards/:id/statement-imports/check`: the lines of a file before importing them. */
export const checkStatementImportRequestSchema = z.strictObject({
  closingDate: calendarDateSchema,
  lines: z.array(statementImportLineSchema).min(1).max(STATEMENT_IMPORT_MAX_LINES),
});

export type CheckStatementImportRequest = z.infer<typeof checkStatementImportRequestSchema>;

export const STATEMENT_IMPORT_LINE_STATES = ['new', 'imported', 'possible_duplicate'] as const;

export const checkedStatementLineSchema = z.object({
  state: z.enum(STATEMENT_IMPORT_LINE_STATES),
  /** What the line may already be on the card; set only for a possible duplicate. */
  match: z
    .object({ id: z.string(), date: calendarDateSchema, note: z.string().nullable() })
    .nullable(),
});

export type CheckedStatementLine = z.infer<typeof checkedStatementLineSchema>;

/** One entry per line of the request, in its order. */
export const checkStatementImportResponseSchema = z.object({
  lines: z.array(checkedStatementLineSchema),
});

export type CheckStatementImportResponse = z.infer<typeof checkStatementImportResponseSchema>;
