import type { MovementGroupLink } from '@pesly/shared';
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

/** A purchase in one payment or a refund, as a statement lists it. */
export interface CardStatementEntry {
  id: string;
  kind: 'purchase' | 'refund';
  currency: 'ARS' | 'USD';
  amount: bigint;
  occurredAt: Date;
  note: string | null;
  categoryId: string | null;
  /** The statement a bank file billed it on, `YYYY-MM`; absent when only its day places it. */
  period?: string;
  groupExpense: MovementGroupLink | null;
}

/** The expenses of a card one by one. */
export interface CardExpenses {
  /** The expenses in `[from, before)`, oldest first. */
  list(scope: AccessScope, card: CreditCard, from: Date, before: Date): Promise<CardExpenseRow[]>;
  /**
   * What may be on the statement of `period`: everything billed on it, and everything that happened
   * in `[from, before)` whatever its billing, newest first. The caller keeps what belongs to it.
   */
  entries(
    scope: AccessScope,
    card: CreditCard,
    range: { period: string; from: Date | null; before: Date },
  ): Promise<CardStatementEntry[]>;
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
