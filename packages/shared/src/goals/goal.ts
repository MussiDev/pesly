import { z } from 'zod';
import { accountCurrencySchema, boundedNameSchema } from '../accounts/account';
import { calendarDateSchema } from '../credit-cards/credit-card';
import { minorUnitsStringSchema } from '../money';
import { movementAmountSchema } from '../movements/movement';

export const GOAL_NAME_MAX_LENGTH = 80;
export const GOAL_NOTE_MAX_LENGTH = 80;
export const GOAL_ENTRIES_PAGE_SIZE_DEFAULT = 50;
export const GOAL_ENTRIES_PAGE_SIZE_MAX = 100;

export const goalNameSchema = boundedNameSchema(GOAL_NAME_MAX_LENGTH);

/**
 * What the owner means to put in every month and on which day (a shorter month uses its last one).
 * A plan: nothing is recorded on its own.
 */
export const goalPlanSchema = z.strictObject({
  amount: movementAmountSchema,
  day: z.number().int().min(1).max(31),
});

export type GoalPlan = z.infer<typeof goalPlanSchema>;

export const GOAL_ENTRY_KINDS = ['contribution', 'withdrawal'] as const;
export const goalEntryKindSchema = z.enum(GOAL_ENTRY_KINDS);
export type GoalEntryKind = z.infer<typeof goalEntryKindSchema>;

export const GOAL_STATUSES = ['active', 'reached', 'overdue'] as const;
export const goalStatusSchema = z.enum(GOAL_STATUSES);
export type GoalStatus = z.infer<typeof goalStatusSchema>;

/**
 * `POST /goals`. The link to an account is set only here and never changes (spec D4); that the
 * account exists, is the caller's and has the same currency is checked by the use case.
 */
export const createGoalRequestSchema = z.strictObject({
  name: goalNameSchema,
  targetAmount: movementAmountSchema,
  currency: accountCurrencySchema,
  targetDate: calendarDateSchema.optional(),
  accountId: z.uuid().optional(),
  plan: goalPlanSchema.optional(),
});

export type CreateGoalRequest = z.infer<typeof createGoalRequestSchema>;

/** `PATCH /goals/:id`: currency and link never change (spec D9); `null` removes a date or a plan. */
export const updateGoalRequestSchema = z
  .strictObject({
    name: goalNameSchema.optional(),
    targetAmount: movementAmountSchema.optional(),
    targetDate: calendarDateSchema.nullable().optional(),
    plan: goalPlanSchema.nullable().optional(),
  })
  .refine((request) => Object.keys(request).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateGoalRequest = z.infer<typeof updateGoalRequestSchema>;

/** `POST /goals/:id/entries`. */
export const createGoalEntryRequestSchema = z.strictObject({
  kind: goalEntryKindSchema,
  amount: movementAmountSchema,
  /** What it was for. */
  note: boundedNameSchema(GOAL_NOTE_MAX_LENGTH).optional(),
});

export type CreateGoalEntryRequest = z.infer<typeof createGoalEntryRequestSchema>;

export const goalIdParamsSchema = z.strictObject({ id: z.uuid() });

export type GoalIdParams = z.infer<typeof goalIdParamsSchema>;

/** `GET /goals/:id/entries`; `limit` defaults to `GOAL_ENTRIES_PAGE_SIZE_DEFAULT` where applied. */
export const listGoalEntriesQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(GOAL_ENTRIES_PAGE_SIZE_MAX).optional(),
});

export type ListGoalEntriesQuery = z.infer<typeof listGoalEntriesQuerySchema>;

/** Money is a minor-units string; `progress` can be negative for a linked goal (overdrawn account). */
export const goalResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  targetAmount: minorUnitsStringSchema,
  currency: accountCurrencySchema,
  targetDate: calendarDateSchema.nullable(),
  accountId: z.uuid().nullable(),
  progress: minorUnitsStringSchema,
  percentage: z.number().int(),
  status: goalStatusSchema,
  monthlyAmountNeeded: minorUnitsStringSchema.nullable(),
  /** An API that predates the plans leaves these two out. */
  plan: z.object({ amount: minorUnitsStringSchema, day: z.number().int() }).nullish(),
  /** The next day of the plan, today included; null without a plan or once the target is reached. */
  nextContribution: calendarDateSchema.nullish(),
  createdAt: z.string(),
});

export type GoalResponse = z.infer<typeof goalResponseSchema>;

/** All the goals of one currency together. Each goal counts up to its own target. */
export const goalTotalSchema = z.strictObject({
  currency: accountCurrencySchema,
  targetAmount: minorUnitsStringSchema,
  saved: minorUnitsStringSchema,
  percentage: z.number().int().min(0).max(100),
});

export type GoalTotal = z.infer<typeof goalTotalSchema>;

export const listGoalsResponseSchema = z.object({
  goals: z.array(goalResponseSchema),
  totals: z.array(goalTotalSchema).optional(),
});

export type ListGoalsResponse = z.infer<typeof listGoalsResponseSchema>;

export const goalEntryResponseSchema = z.object({
  id: z.uuid(),
  kind: goalEntryKindSchema,
  amount: minorUnitsStringSchema,
  note: z.string().nullish(),
  createdAt: z.string(),
});

export type GoalEntryResponse = z.infer<typeof goalEntryResponseSchema>;

export const recordGoalEntryResponseSchema = z.object({
  entry: goalEntryResponseSchema,
  goal: goalResponseSchema,
});

export type RecordGoalEntryResponse = z.infer<typeof recordGoalEntryResponseSchema>;

export const listGoalEntriesResponseSchema = z.object({
  entries: z.array(goalEntryResponseSchema),
});

export type ListGoalEntriesResponse = z.infer<typeof listGoalEntriesResponseSchema>;
