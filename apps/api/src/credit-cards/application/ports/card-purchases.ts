import type { AccessScope } from '../../../shared/access';
import type { CreditCard } from '../../domain/credit-card';
import type { DailyPurchase } from '../../domain/statement-assignment';

/**
 * The purchases of a card, as sums per local day and currency; the movements module implements it
 * (spec D4, D7). Purchases are the expenses on the card's two linked accounts.
 */
export interface CardPurchases {
  dailyPurchases(scope: AccessScope, card: CreditCard, timeZone: string): Promise<DailyPurchase[]>;
}

export interface CardExpenseRow {
  id: string;
  currency: 'ARS' | 'USD';
  amount: bigint;
  occurredAt: Date;
  note: string | null;
  /** Whether a bank file already placed it on a statement of this card. */
  billed: boolean;
}

/** The expenses of a card one by one, to recognise the lines of a bank file among them. */
export interface CardExpenses {
  /** The expenses in `[from, before)`, oldest first. */
  list(scope: AccessScope, card: CreditCard, from: Date, before: Date): Promise<CardExpenseRow[]>;
  /**
   * Places an expense of the card, in that currency, on the statement of `period`. `false` when it
   * is missing, not the caller's or not an expense of this card.
   */
  bill(
    scope: AccessScope<'write'>,
    card: CreditCard,
    expense: { id: string; currency: 'ARS' | 'USD' },
    period: string,
  ): Promise<boolean>;
}
