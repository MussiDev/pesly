import { z } from 'zod';
import { accountCurrencySchema } from '../accounts/account';
import { exactIntegerStringSchema } from '../money';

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
  payments: count,
  /** Refunds and statements marked as already paid. */
  adjustments: count,
  /** Expenses shared with a group: they stay on the card, so no group loses its payment. */
  keptGroupExpenses: count,
  /** How the balance of each other account changes, minor units with sign. */
  accounts: z.array(
    z.object({
      accountId: z.string(),
      name: z.string(),
      currency: accountCurrencySchema,
      change: exactIntegerStringSchema,
    }),
  ),
});

export type CardContentsResponse = z.infer<typeof cardContentsResponseSchema>;
