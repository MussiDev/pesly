import { z } from 'zod';
import { exactIntegerStringSchema } from '../money';

/**
 * What the groups of the user add to a period besides their spending. Net is income plus `received`
 * plus `compensated`, minus expenses, minus `paidForOthers`.
 */
export const groupAmountsSchema = z.object({
  /** The others' part of what the user paid, when their money went out. */
  paidForOthers: exactIntegerStringSchema,
  /** What they got back from it: income. */
  received: exactIntegerStringSchema,
  /** What they got back of older debts, which never counted as money going out: not income. */
  returned: exactIntegerStringSchema,
  /** Cancelled against what the user owed, without any cash. */
  compensated: exactIntegerStringSchema,
  /** The part of `received` and `returned` that names no account of the user. */
  withoutAccount: exactIntegerStringSchema,
});
export type GroupAmountsResponse = z.infer<typeof groupAmountsSchema>;
