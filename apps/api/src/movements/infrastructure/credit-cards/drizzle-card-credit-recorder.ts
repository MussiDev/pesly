import type {
  CardCredit,
  CardCreditRecorder,
} from '../../../credit-cards/application/ports/card-credit-recorder';
import type { AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import { DuplicateMovementId } from '../../domain/errors';
import { DrizzleMovementRepository } from '../db/drizzle-movement-repository';

/**
 * Stores the credit as an adjustment on the card's account. The database key from the movement to
 * the account carries the owner, so an account of someone else is refused as not found.
 */
export function createCardCreditRecorder(db: Database): CardCreditRecorder {
  const movements = new DrizzleMovementRepository(db);
  return {
    async record(scope: AccessScope<'write'>, credit: CardCredit, id?: string): Promise<void> {
      try {
        await movements.insert(
          scope,
          {
            type: 'adjustment',
            accountId: credit.accountId,
            amount: credit.amount,
            occurredAt: credit.occurredAt,
            note: credit.note ?? null,
            cardStatement: { ...credit.statement, kind: credit.kind },
          },
          id,
        );
      } catch (error) {
        // The same credit stored by a repeated request.
        if (!(error instanceof DuplicateMovementId)) throw error;
      }
    },
  };
}
