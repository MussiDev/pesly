import type { AccessScope } from '../../../shared/access';

export interface CardCredit {
  accountId: string;
  amount: bigint;
  occurredAt: Date;
  note?: string;
  statement: { cardId: string; period: string };
  /** A refund lowers the statement total; a payment covers it. */
  kind: 'refund' | 'payment';
}

/**
 * Lowers the debt of a card without money leaving any account: a refund the bank applied or a
 * statement that was paid before Pesly knew. Stored as a balance adjustment, so it is neither an
 * expense nor an income. With an `id` that is already stored it changes nothing.
 */
export interface CardCreditRecorder {
  record(scope: AccessScope<'write'>, credit: CardCredit, id?: string): Promise<void>;
}
