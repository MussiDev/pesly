import type { AccessScope } from '../../../shared/access';
import type { CreditCard } from '../../domain/credit-card';

/**
 * What a restart covers: the statement `period` and the later ones. What names no statement is told
 * apart by its instant: a purchase belongs to the range from `purchasesFrom` on (the day after the
 * previous closing), a payment from `paymentsFrom` on (the day after the closing of `period`, since
 * one made before it pays an earlier statement).
 */
export interface CardContentsRange {
  period: string;
  purchasesFrom: Date;
  paymentsFrom: Date;
}

export interface CardContentsSummary {
  expenses: number;
  installmentPurchases: number;
  payments: number;
  adjustments: number;
  /** Expenses that carry a group expense: a restart keeps them. */
  keptGroupExpenses: number;
  /** How the balance of each other account changes, with sign. */
  accounts: { accountId: string; name: string; currency: 'ARS' | 'USD'; change: bigint }[];
}

/** What is loaded on a card, all of it or from a statement on, leaving the card itself. */
export interface CardContents {
  summarize(
    scope: AccessScope,
    card: CreditCard,
    range: CardContentsRange | null,
  ): Promise<CardContentsSummary>;
  /**
   * In one transaction: deletes the movements of the range (payments included, group expenses
   * kept), the installment purchases that start in it, its statements, its automatic debit claims
   * and the import fingerprints of its lines (and of the lines that name no statement). A purchase
   * that started earlier is kept whole, so no earlier statement changes. The automatic debit
   * accounts stay linked, starting again on `today`.
   */
  erase(
    scope: AccessScope<'write'>,
    card: CreditCard,
    range: CardContentsRange | null,
    today: string,
  ): Promise<void>;
}
