import { ACCOUNT_CURRENCIES, clampDay, type AccountCurrency } from '@pesly/shared';

export type GoalStatus = 'active' | 'reached' | 'overdue';

interface CountedGoal {
  id: string;
  accountId: string | null;
  currency: AccountCurrency;
  targetAmount: bigint;
  progress: bigint;
}

export interface GoalsTotal {
  currency: AccountCurrency;
  targetAmount: bigint;
  saved: bigint;
  percentage: bigint;
}

/**
 * The goals of each currency together. What one goal has over its target does not fill another, and
 * goals that follow the same account share its balance: it counts once, up to their targets.
 */
export function goalTotals(goals: readonly CountedGoal[]): GoalsTotal[] {
  return ACCOUNT_CURRENCIES.flatMap((currency) => {
    const funds = new Map<string, { target: bigint; progress: bigint }>();
    for (const goal of goals) {
      if (goal.currency !== currency) continue;
      const key = goal.accountId ?? goal.id;
      const fund = funds.get(key);
      funds.set(key, {
        target: (fund?.target ?? 0n) + goal.targetAmount,
        progress: goal.progress,
      });
    }
    if (funds.size === 0) return [];
    let targetAmount = 0n;
    let saved = 0n;
    for (const { target, progress } of funds.values()) {
      targetAmount += target;
      if (progress > 0n) saved += progress > target ? target : progress;
    }
    return [{ currency, targetAmount, saved, percentage: percentageOf(targetAmount, saved) }];
  });
}

/** Integer part of progress over target, 0 for negative progress, not capped at 100 (AC-09, AC-21). */
export function percentageOf(target: bigint, progress: bigint): bigint {
  if (progress <= 0n) return 0n;
  return (progress * 100n) / target;
}

/** A goal due today is not overdue; reaching the target wins over a passed date (AC-11, AC-12). */
export function goalStatus(
  target: bigint,
  progress: bigint,
  targetDate: string | null,
  today: string,
): GoalStatus {
  if (progress >= target) return 'reached';
  if (targetDate !== null && targetDate < today) return 'overdue';
  return 'active';
}

/** Months from the current one to the target month, both included. Dates are `YYYY-MM-DD`. */
export function monthsLeft(targetDate: string, today: string): number {
  const [targetYear = 0, targetMonth = 0] = targetDate.split('-').map(Number);
  const [year = 0, month = 0] = today.split('-').map(Number);
  return (targetYear - year) * 12 + (targetMonth - month) + 1;
}

/** The next day of a monthly plan on or after `today`, both `YYYY-MM-DD`. */
export function nextPlannedDay(day: number, today: string): string {
  const [year = 0, month = 0] = today.split('-').map(Number);
  const thisMonth = clampDay(year, month, day);
  if (thisMonth >= today) return thisMonth;
  return month === 12 ? clampDay(year + 1, 1, day) : clampDay(year, month + 1, day);
}

/** Remaining amount over the months left, rounded up to the minor unit (AC-10, AC-25, AC-26). */
export function monthlyAmountNeeded(
  target: bigint,
  progress: bigint,
  targetDate: string | null,
  today: string,
): bigint | null {
  if (targetDate === null) return null;
  if (goalStatus(target, progress, targetDate, today) !== 'active') return null;
  const months = BigInt(monthsLeft(targetDate, today));
  return (target - progress + months - 1n) / months;
}
