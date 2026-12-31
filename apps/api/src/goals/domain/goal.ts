import { MOVEMENT_AMOUNT_MAX_MINOR_UNITS, type AccountCurrency } from '@pesly/shared';
import { InvalidGoalInput } from './errors';

/** What the owner means to put in every month. Nothing is recorded on its own. */
export interface GoalPlan {
  amount: bigint;
  /** 1 to 31; a shorter month uses its last day. */
  day: number;
}

/** A savings goal. Money is in minor units; `targetDate` is a `YYYY-MM-DD` calendar day. */
export interface Goal {
  id: string;
  name: string;
  targetAmount: bigint;
  currency: AccountCurrency;
  targetDate: string | null;
  /** Set only at creation; a linked goal's progress is the account balance. */
  accountId: string | null;
  plan: GoalPlan | null;
  createdAt: Date;
}

export type GoalEntryKind = 'contribution' | 'withdrawal';

/** A manual contribution or withdrawal of a goal that is not linked to an account. */
export interface GoalEntry {
  id: string;
  kind: GoalEntryKind;
  amount: bigint;
  /** What it was for, in the owner's words. */
  note: string | null;
  createdAt: Date;
}

/** Per-user cap on goals (FR-14). */
export const MAX_GOALS = 100;

export const GOAL_NAME_MAX_LENGTH = 80;

/** The largest request amount; progress of unlinked goals never goes above it, so sums fit int64. */
export const MAX_GOAL_PROGRESS = MOVEMENT_AMOUNT_MAX_MINOR_UNITS;

/** Name rules of the contract, repeated here so a use case never stores what the schema would refuse. */
export function assertGoalName(name: string): void {
  const length = Array.from(name.trim()).length;
  if (length < 1 || length > GOAL_NAME_MAX_LENGTH) throw new InvalidGoalInput('body.name');
}

/** The rules of the contract for a plan, repeated for the same reason. */
export function assertGoalPlan(plan: GoalPlan): void {
  assertGoalAmount(plan.amount, 'body.plan.amount');
  if (!Number.isInteger(plan.day) || plan.day < 1 || plan.day > 31) {
    throw new InvalidGoalInput('body.plan.day');
  }
}

/** Positive and inside the largest request amount. */
export function assertGoalAmount(amount: bigint, field: string): void {
  if (amount <= 0n || amount > MAX_GOAL_PROGRESS) throw new InvalidGoalInput(field);
}
