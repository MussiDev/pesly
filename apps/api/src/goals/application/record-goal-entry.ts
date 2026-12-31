import { notFoundUnlessAllowed, type AccessScope } from '../../shared/access';
import { GoalLinkedToAccount } from '../domain/errors';
import { assertGoalAmount, type GoalEntry, type GoalEntryKind } from '../domain/goal';
import { buildGoalView, todayFor, type GoalDependencies, type GoalView } from './goal-view';

export interface RecordGoalEntryInput {
  kind: GoalEntryKind;
  amount: bigint;
  note?: string | undefined;
  /** Chosen by the client; a repeated one answers the stored entry instead of recording it. */
  id?: string;
}

export class RecordGoalEntry {
  constructor(private readonly deps: GoalDependencies) {}

  /**
   * A linked goal refuses entries (`GoalLinkedToAccount`). The repository applies the withdrawal
   * and size rules atomically under a row lock, so the progress it returns is the one it checked.
   */
  async execute(
    scope: AccessScope<'write'>,
    goalId: string,
    input: RecordGoalEntryInput,
  ): Promise<{ entry: GoalEntry; goal: GoalView; replayed?: true }> {
    assertGoalAmount(input.amount, 'body.amount');
    const goal = notFoundUnlessAllowed(await this.deps.goals.findById(scope, goalId));
    if (goal.accountId !== null) throw new GoalLinkedToAccount();
    const recorded = notFoundUnlessAllowed(
      await this.deps.goals.recordEntry(scope, goalId, {
        kind: input.kind,
        amount: input.amount,
        note: input.note ?? null,
        ...(input.id === undefined ? {} : { id: input.id }),
      }),
    );
    const today = await todayFor(this.deps, scope.userId);
    return {
      entry: recorded.entry,
      goal: buildGoalView(goal, recorded.progress, today),
      ...(recorded.replayed ? { replayed: recorded.replayed } : {}),
    };
  }
}
