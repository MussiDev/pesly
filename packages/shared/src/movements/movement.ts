import { z } from 'zod';
import { LIST_ACCOUNTS_DEFAULT_LIMIT, LIST_ACCOUNTS_MAX_LIMIT } from '../accounts/account';
import { scaledRateStringSchema } from '../exchange-rates/exchange-rate';
import { rateTypeSchema } from '../rate-types';
import { localDateSchema, movementFilterShape } from './movement-filters';
import { ACCOUNT_CURRENCIES } from '../accounts/account';
import { movementTagsSchema } from './tag';

/** Every stored type. An `adjustment` is created only by setting an account balance. */
export const MOVEMENT_TYPES = ['expense', 'income', 'transfer', 'exchange', 'adjustment'] as const;
export const movementTypeSchema = z.enum(MOVEMENT_TYPES);
export type MovementType = z.infer<typeof movementTypeSchema>;

/** The types a user may create or edit through `POST /movements` and the create form. */
export const CREATABLE_MOVEMENT_TYPES = ['expense', 'income', 'transfer', 'exchange'] as const;
export const creatableMovementTypeSchema = z.enum(CREATABLE_MOVEMENT_TYPES);
export type CreatableMovementType = z.infer<typeof creatableMovementTypeSchema>;

/** The types that carry a category (and so a category kind). */
export const CATEGORIZED_MOVEMENT_TYPES = ['expense', 'income'] as const;
export const categorizedMovementTypeSchema = z.enum(CATEGORIZED_MOVEMENT_TYPES);
export type CategorizedMovementType = z.infer<typeof categorizedMovementTypeSchema>;

export const MOVEMENT_RATE_SOURCES = ['automatic', 'manual', 'implied'] as const;
export const movementRateSourceSchema = z.enum(MOVEMENT_RATE_SOURCES);
export type MovementRateSource = z.infer<typeof movementRateSourceSchema>;

/** Same bound as the opening balance of an account: well below 2^53 and the int64 range. */
export const MOVEMENT_AMOUNT_MAX_MINOR_UNITS = 10n ** 15n;
export const MOVEMENT_NOTE_MAX_LENGTH = 500;

/** A positive minor-units integer string, 1..10^15, with no leading zeros. */
export const movementAmountSchema = z
  .string()
  .regex(/^[1-9]\d{0,15}$/, 'Amount must be a positive integer string')
  .pipe(
    z.string().refine((text) => BigInt(text) <= MOVEMENT_AMOUNT_MAX_MINOR_UNITS, {
      message: `Amount must not exceed ${MOVEMENT_AMOUNT_MAX_MINOR_UNITS} minor units`,
    }),
  );

/**
 * A signed, non-zero minor-units integer string with absolute value at most 10^15, no leading zeros
 * and no plus sign. The response amount of any movement, since an adjustment may be negative.
 */
export const signedMovementAmountSchema = z
  .string()
  .regex(/^-?[1-9]\d{0,15}$/, 'Amount must be a non-zero integer string')
  .pipe(
    z.string().refine(
      (text) => {
        const value = BigInt(text);
        return (value < 0n ? -value : value) <= MOVEMENT_AMOUNT_MAX_MINOR_UNITS;
      },
      {
        message: `Amount must be within plus or minus ${MOVEMENT_AMOUNT_MAX_MINOR_UNITS} minor units`,
      },
    ),
  );

const YEAR_MIN = 1970;
const YEAR_MAX = 2100;

/** An ISO 8601 UTC instant (`...Z`), a real calendar instant, year 1970 to 2100. */
export const occurredAtSchema = z.iso.datetime().refine(
  (text) => {
    const year = Number.parseInt(text.slice(0, 4), 10);
    return year >= YEAR_MIN && year <= YEAR_MAX;
  },
  { message: `Date must be between ${YEAR_MIN} and ${YEAR_MAX}` },
);

const CONTROL_OR_FORMAT_CHARACTER = /[\p{Cc}\p{Cf}]/u;

/**
 * Trimmed note of at most 500 code points, no control or format characters. A note that is empty
 * after trimming becomes `undefined`. The control check runs before trimming, as for account names.
 */
export const movementNoteSchema = z.string().transform((raw, ctx) => {
  if (CONTROL_OR_FORMAT_CHARACTER.test(raw)) {
    ctx.addIssue({ code: 'custom', message: 'Note must not contain control or format characters' });
  }
  const note = raw.normalize('NFC').trim();
  if (Array.from(note).length > MOVEMENT_NOTE_MAX_LENGTH) {
    ctx.addIssue({
      code: 'custom',
      message: `Note must be at most ${MOVEMENT_NOTE_MAX_LENGTH} characters`,
    });
  }
  return note === '' ? undefined : note;
});

export const movementRateRequestSchema = z.discriminatedUnion('source', [
  z.object({ source: z.literal('automatic') }),
  z.object({ source: z.literal('manual'), value: scaledRateStringSchema }),
]);
export type MovementRateRequest = z.infer<typeof movementRateRequestSchema>;

const createCategorizedMovementSchema = z.object({
  type: categorizedMovementTypeSchema,
  accountId: z.uuid(),
  categoryId: z.uuid(),
  amount: movementAmountSchema,
  occurredAt: occurredAtSchema,
  note: movementNoteSchema.optional(),
  tags: movementTagsSchema.optional(),
  rate: movementRateRequestSchema,
});

const createTransferSchema = z.object({
  type: z.literal('transfer'),
  accountId: z.uuid(),
  destinationAccountId: z.uuid(),
  amount: movementAmountSchema,
  occurredAt: occurredAtSchema,
  note: movementNoteSchema.optional(),
});

/** `accountId` is the source; `amount` leaves it and `destinationAmount` enters the destination. */
const createExchangeSchema = z.object({
  type: z.literal('exchange'),
  accountId: z.uuid(),
  destinationAccountId: z.uuid(),
  amount: movementAmountSchema,
  destinationAmount: movementAmountSchema,
  occurredAt: occurredAtSchema,
  note: movementNoteSchema.optional(),
});

/**
 * The identifier a device picks before it knows whether it is online. Only a creation takes it: an
 * edit names its movement in the path, so the update schemas leave it out and strip it.
 */
const deviceIdField = { id: z.uuid().optional() };

/**
 * `POST /movements`, discriminated on `type`. For expense and income the client picks the rate
 * source and the automatic value is resolved on the server; transfers and exchanges carry no
 * category and no rate (an exchange's rate is implied by its two amounts). Foreign keys are stripped.
 * An optional `id` makes the creation idempotent: the same owner sending it again gets the stored
 * movement back instead of a second row.
 */
export const createMovementRequestSchema = z.discriminatedUnion('type', [
  createCategorizedMovementSchema.extend({ type: z.literal('expense'), ...deviceIdField }),
  createCategorizedMovementSchema.extend({ type: z.literal('income'), ...deviceIdField }),
  createTransferSchema.extend(deviceIdField),
  createExchangeSchema.extend(deviceIdField),
]);
export type CreateMovementRequest = z.infer<typeof createMovementRequestSchema>;

/**
 * What an edit may do with the rate of an expense or income: `keep` leaves the stored rate, its
 * source and its rate type untouched; `automatic` and `manual` freeze a new one.
 */
export const movementRateUpdateSchema = z.discriminatedUnion('source', [
  z.object({ source: z.literal('keep') }),
  z.object({ source: z.literal('automatic') }),
  z.object({ source: z.literal('manual'), value: scaledRateStringSchema }),
]);
export type MovementRateUpdate = z.infer<typeof movementRateUpdateSchema>;

const updateCategorizedMovementSchema = createCategorizedMovementSchema.extend({
  rate: movementRateUpdateSchema,
});

/**
 * `PUT /movements/:id`: a full replacement with the shape of a creation, so an omitted note or tags
 * clears them. The type must match the stored one. Only the rate of an expense or income differs
 * from `createMovementRequestSchema` (it may be `keep`).
 */
export const updateMovementRequestSchema = z.discriminatedUnion('type', [
  updateCategorizedMovementSchema.extend({ type: z.literal('expense') }),
  updateCategorizedMovementSchema.extend({ type: z.literal('income') }),
  createTransferSchema,
  createExchangeSchema,
]);
export type UpdateMovementRequest = z.infer<typeof updateMovementRequestSchema>;

export const movementIdParamsSchema = z.object({
  id: z.uuid(),
});
export type MovementIdParams = z.infer<typeof movementIdParamsSchema>;

export const LIST_MOVEMENTS_MAX_LIMIT = LIST_ACCOUNTS_MAX_LIMIT;
export const LIST_MOVEMENTS_DEFAULT_LIMIT = LIST_ACCOUNTS_DEFAULT_LIMIT;

/** `z.coerce.number()` turns '' and whitespace into 0; a blank query value must fail instead. */
function queryInteger<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? Number.NaN : value),
    schema,
  );
}

export const listMovementsQuerySchema = z
  .object({
    limit: queryInteger(z.coerce.number().int().min(1).max(LIST_MOVEMENTS_MAX_LIMIT)).default(
      LIST_MOVEMENTS_DEFAULT_LIMIT,
    ),
    offset: queryInteger(z.coerce.number().int().min(0)).default(0),
  })
  .extend(movementFilterShape)
  .extend({
    /**
     * `"true"` also answers what the total counts beside the movements (P-08): the installment
     * purchases of the page's days and which rows are card refunds. The previous release never
     * sends it, so it gets the rows it knows.
     */
    withCardPurchases: z.enum(['true', 'false']).optional(),
  })
  // A refinement placed before `.extend` would not compose, so it goes last.
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to, {
    path: ['from'],
    message: 'from must not be later than to',
  });
export type ListMovementsQuery = z.infer<typeof listMovementsQuerySchema>;

export const movementResponseSchema = z.object({
  id: z.string(),
  type: movementTypeSchema,
  accountId: z.string(),
  categoryId: z.string().nullable(),
  destinationAccountId: z.string().nullable(),
  amount: signedMovementAmountSchema,
  destinationAmount: movementAmountSchema.nullable(),
  occurredAt: z.iso.datetime(),
  note: z.string().nullable(),
  rate: scaledRateStringSchema.nullable(),
  rateSource: movementRateSourceSchema.nullable(),
  rateType: rateTypeSchema.nullable(),
  createdAt: z.iso.datetime(),
  tags: z.array(z.string()),
});
export type MovementResponse = z.infer<typeof movementResponseSchema>;

/** The group expense a movement was sent to (or adopted by); `adopted` is true when it was adopted. */
export const movementGroupLinkSchema = z.strictObject({
  groupId: z.uuid(),
  expenseId: z.uuid(),
  adopted: z.boolean(),
});
export type MovementGroupLink = z.infer<typeof movementGroupLinkSchema>;

export const movementDetailResponseSchema = movementResponseSchema.extend({
  groupExpense: movementGroupLinkSchema.nullable(),
});
export type MovementDetailResponse = z.infer<typeof movementDetailResponseSchema>;

/** An installment purchase as the movement list shows it: read only, and not a movement. */
export const listedInstallmentPurchaseSchema = z.object({
  id: z.uuid(),
  cardId: z.uuid(),
  cardName: z.string(),
  categoryId: z.uuid(),
  currency: z.enum(ACCOUNT_CURRENCIES),
  /** The sum of its installments, which is what the total counts. */
  amount: movementAmountSchema,
  installmentCount: z.number().int().min(1),
  purchasedOn: localDateSchema,
  note: z.string().nullable(),
});
export type ListedInstallmentPurchase = z.infer<typeof listedInstallmentPurchaseSchema>;

/** A payment of a group that entered one of the person's accounts: read only, and not a movement. */
export const listedGroupPaymentSchema = z.object({
  id: z.uuid(),
  /** Null when the person is no longer in the group, so there is nothing to open. */
  groupId: z.uuid().nullable(),
  groupName: z.string(),
  /** Null for a member with no name left (an erased account). */
  payerName: z.string().nullable(),
  accountId: z.uuid(),
  currency: z.enum(ACCOUNT_CURRENCIES),
  amount: movementAmountSchema,
  occurredAt: z.iso.datetime(),
  /** The part that gives back an older debt, which is not income. Absent when there is none. */
  returned: movementAmountSchema.optional(),
});
export type ListedGroupPayment = z.infer<typeof listedGroupPaymentSchema>;

export const listMovementsResponseSchema = z.object({
  items: z.array(movementResponseSchema),
  total: z.number().int().min(0),
  limit: z.number().int().min(1).max(LIST_MOVEMENTS_MAX_LIMIT),
  offset: z.number().int().min(0),
  /** Links of the movements on this page, keyed by movement id; empty when none is linked. */
  groupLinks: z.record(z.uuid(), movementGroupLinkSchema),
  /** Absent in the previous release. Newest first; `total` and `offset` do not count them. */
  installmentPurchases: z.array(listedInstallmentPurchaseSchema).default([]),
  /** Absent in the previous release. Newest first; `total` and `offset` do not count them. */
  groupPayments: z.array(listedGroupPaymentSchema).default([]),
  /** Absent in the previous release: the movements of this page that are card refunds. */
  cardRefundIds: z.array(z.string()).default([]),
});
export type ListMovementsResponse = z.infer<typeof listMovementsResponseSchema>;
