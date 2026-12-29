import type { AccessScope } from '../../../shared/access';

export interface ExpenseToRecord {
  accountId: string;
  categoryId: string;
  amount: bigint;
  occurredAt: Date;
  note?: string;
  rate: { source: 'automatic' } | { source: 'manual'; value: bigint };
}

export interface RecordedExpense {
  id: string;
  occurredAt: Date;
  /** What the stored movement holds, which may not be what this call asked for. */
  amount: bigint;
}

/**
 * Records an expense movement on an account; the movements module implements it so every movement
 * rule applies unchanged (spec: a confirmed or automatic occurrence is a normal expense).
 *
 * Both methods use `id` as the movement id and are idempotent by it: a movement already stored
 * under it is returned as it is, whatever `expense` says, and nothing is written; an id owned by
 * someone else raises `ResourceNotFound`.
 */
export interface ExpenseRecorder {
  /** A new expense counts against the manual write limit. */
  record(
    scope: AccessScope<'write'>,
    id: string,
    expense: ExpenseToRecord,
  ): Promise<RecordedExpense>;

  /** The job's path: no write limit. */
  recordOnce(
    scope: AccessScope<'write'>,
    id: string,
    expense: ExpenseToRecord,
  ): Promise<RecordedExpense>;
}
