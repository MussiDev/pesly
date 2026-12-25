import { z } from 'zod';

const count = z.number().int().nonnegative();

/**
 * `?from=YYYY-MM` of `/credit-cards/:id/contents`: that statement and the later ones. Without it, all
 * of them.
 */
export const cardContentsQuerySchema = z.strictObject({
  from: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
});

export type CardContentsQuery = z.infer<typeof cardContentsQuerySchema>;

/** `GET /credit-cards/:id/contents`: what restarting the card would delete. */
export const cardContentsResponseSchema = z.object({
  expenses: count,
  installmentPurchases: count,
  /** They leave the card; the other account keeps its balance. */
  payments: count,
  /** Refunds and statements marked as already paid. */
  adjustments: count,
  /** Expenses shared with a group: they stay on the card, so no group loses its payment. */
  keptGroupExpenses: count,
});

export type CardContentsResponse = z.infer<typeof cardContentsResponseSchema>;
