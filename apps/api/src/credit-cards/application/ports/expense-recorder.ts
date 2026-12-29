import type { AccessScope } from '../../../shared/access';

export interface ExpenseToRecord {
  accountId: string;
  categoryId: string;
  amount: bigint;
  occurredAt: Date;
  note?: string;
  /** The statement of `cardId` that billed it, when a bank file says so. */
  statement?: { cardId: string; period: string };
  rate: { source: 'automatic' } | { source: 'manual'; value: bigint };
}

/** A stored movement, as far as a retry needs to compare it with the request. */
export interface StoredExpense {
  type: string;
  accountId: string;
  categoryId: string | null;
  amount: bigint;
  occurredAt: Date;
  note: string | null;
  /** `null` for a movement that has no rate. */
  rate: { source: string; value: bigint } | null;
}

/**
 * Records an expense movement on an account; the movements module implements it so every movement
 * rule applies unchanged (spec D7).
 */
export interface ExpenseRecorder {
  record(
    scope: AccessScope<'write'>,
    expense: ExpenseToRecord,
    /** Chosen by the client; an id already taken is rejected and spends no limit unit. */
    id?: string,
  ): Promise<{ id: string; occurredAt: Date }>;
  /** The caller's own movement with that id, or `null`. */
  find(scope: AccessScope, id: string): Promise<StoredExpense | null>;
  /**
   * The same recording without spending a unit of the creation limit. Only for a caller that has
   * taken its own unit for the whole request, like the statement import (one unit for up to 300
   * lines); every other movement rule still applies.
   */
  recordUnmetered(
    scope: AccessScope<'write'>,
    expense: ExpenseToRecord,
  ): Promise<{ id: string; occurredAt: Date }>;
}
