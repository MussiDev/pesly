import { AppError, dateInTimeZone } from '@pesly/shared';
import { notFoundUnlessAllowed, type AccessScope } from '../../shared/access';
import { assignStatement } from '../domain/statement-assignment';
import { zoneAndToday, type CreditCardDependencies } from './dependencies';
import { ensureStatements } from './ensure-statements';
import type { ExpenseToRecord, StoredExpense } from './ports/expense-recorder';

export interface CardExpenseInput {
  currency: 'ARS' | 'USD';
  categoryId: string;
  amount: bigint;
  occurredAt: Date;
  note?: string;
  rate: ExpenseToRecord['rate'];
  /** The statement a bank file billed it on; its day places it otherwise. */
  period?: string;
  /** Chosen by the client; a repeated one answers the stored expense instead of recording it. */
  id?: string;
}

export interface RecordedCardExpense {
  movementId: string;
  accountId: string;
  currency: 'ARS' | 'USD';
  amount: bigint;
  occurredAt: Date;
  statementId: string | null;
  /** Set when the expense already existed and nothing was written. */
  replayed?: true;
}

/** Whether the stored movement is the one this request would have recorded. */
function isSameExpense(stored: StoredExpense, expense: ExpenseToRecord): boolean {
  return (
    stored.type === 'expense' &&
    stored.accountId === expense.accountId &&
    stored.categoryId === expense.categoryId &&
    stored.amount === expense.amount &&
    stored.occurredAt.getTime() === expense.occurredAt.getTime() &&
    (stored.note ?? '') === (expense.note ?? '') &&
    // An automatic rate is whatever was current then, so only its source is compared.
    stored.rate?.source === expense.rate.source &&
    (expense.rate.source === 'automatic' || stored.rate.value === expense.rate.value)
  );
}

export class RecordCardExpense {
  constructor(
    private readonly deps: Pick<
      CreditCardDependencies,
      'cards' | 'timeZones' | 'clock' | 'expenses'
    >,
  ) {}

  /**
   * Records an expense on the card's linked account of the chosen currency (FR-01). The statement
   * is derived from the purchase's local day, never stored (spec D2). Missing or foreign card:
   * `ResourceNotFound`, before anything is recorded; movement rule failures propagate unchanged.
   */
  async execute(
    scope: AccessScope<'write'>,
    cardId: string,
    input: CardExpenseInput,
  ): Promise<RecordedCardExpense> {
    const card = notFoundUnlessAllowed(await this.deps.cards.findById(scope, cardId));
    const accountId = input.currency === 'ARS' ? card.arsAccountId : card.usdAccountId;
    const { timeZone, today } = await zoneAndToday(this.deps, scope.userId);
    const statements = await ensureStatements(this.deps.cards, scope, card, today);

    const expense: ExpenseToRecord = {
      accountId,
      categoryId: input.categoryId,
      amount: input.amount,
      occurredAt: input.occurredAt,
      rate: input.rate,
      ...(input.note === undefined ? {} : { note: input.note }),
      ...(input.period === undefined
        ? {}
        : { statement: { cardId: card.id, period: input.period } }),
    };
    const { recorded, replayed } = await this.recordOrReplay(scope, expense, input.id);

    const billed = statements.find((candidate) => candidate.period === input.period);
    const statement =
      billed ?? assignStatement(dateInTimeZone(recorded.occurredAt, timeZone), statements);
    return {
      movementId: recorded.id,
      accountId,
      currency: input.currency,
      amount: input.amount,
      occurredAt: recorded.occurredAt,
      statementId: statement?.id ?? null,
      ...(replayed ? { replayed } : {}),
    };
  }

  /**
   * The stored expense is looked up first, so a retry never fails for something that changed since
   * and spends no write limit unit. A concurrent attempt that loses the id reads the winner's.
   */
  private async recordOrReplay(
    scope: AccessScope<'write'>,
    expense: ExpenseToRecord,
    id: string | undefined,
  ): Promise<{ recorded: { id: string; occurredAt: Date }; replayed?: true }> {
    const lookup = async () => (id === undefined ? null : await this.deps.expenses.find(scope, id));
    let stored = await lookup();
    if (stored === null) {
      try {
        return { recorded: await this.deps.expenses.record(scope, expense, id) };
      } catch (error) {
        stored = await lookup();
        if (stored === null) throw error;
      }
    }
    if (!isSameExpense(stored, expense)) {
      throw new AppError('REQUEST_ID_REUSED', 'This id already recorded another movement');
    }
    return { recorded: { id: id as string, occurredAt: stored.occurredAt }, replayed: true };
  }
}
