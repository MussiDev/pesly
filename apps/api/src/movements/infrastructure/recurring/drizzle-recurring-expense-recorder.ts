import type {
  ExpenseRecorder,
  RecordedExpense,
} from '../../../recurring/application/ports/expense-recorder';
import type { AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import type { Logger } from '../../../shared/logging/logger';
import {
  createMovementsExpenseRecorder,
  type ExpenseRecorderOptions,
} from '../accounts/drizzle-expense-recorder';

/**
 * `record` goes through `RecordManualMovement` (the same use case and manual limiter bucket as
 * `POST /movements`); `recordOnce` is the job's unmetered path. Both are keyed by the occurrence
 * id, so every movement rule applies unchanged to a new expense.
 */
export function createRecurringExpenseRecorder(
  db: Database,
  logger: Logger,
  options: ExpenseRecorderOptions = {},
): ExpenseRecorder {
  const recorder = createMovementsExpenseRecorder(db, logger, options);

  // Looked up first: an expense already stored is linked even if its account or category was
  // archived since, and spends no write unit.
  const stored = async (scope: AccessScope, id: string): Promise<RecordedExpense | null> => {
    const found = await recorder.find(scope, id);
    return found === null ? null : { id, occurredAt: found.occurredAt, amount: found.amount };
  };

  return {
    record: async (scope, id, expense) =>
      (await stored(scope, id)) ?? {
        ...(await recorder.record(scope, expense, id)),
        amount: expense.amount,
      },
    recordOnce: async (scope, id, expense) =>
      (await stored(scope, id)) ?? {
        ...(await recorder.recordUnmeteredWithId(scope, id, expense)),
        amount: expense.amount,
      },
  };
}
