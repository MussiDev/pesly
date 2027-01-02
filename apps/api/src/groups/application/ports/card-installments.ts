import type { AccountCurrency } from '@pesly/shared';

/** One installment of a card purchase, as it can become a group expense. */
export interface SendableInstallment {
  purchaseId: string;
  number: number;
  amount: bigint;
  currency: AccountCurrency;
  /** Its statement is the current one or an earlier one. */
  due: boolean;
  /** True when a group expense already points at it. */
  sent: boolean;
}

export interface LockedInstallment {
  amount: bigint;
  /** The default key of the category of its purchase; null for a custom one. */
  categoryDefaultKey: string | null;
}

/** The card installments of a user; `Unit` is the repository's open transaction. */
export interface CardInstallments<Unit = unknown> {
  /** Null when it does not exist or is not the user's. */
  find(userId: string, purchaseId: string, number: number): Promise<SendableInstallment | null>;
  /** The same, holding its purchase so nobody deletes it until the unit ends. */
  lock(
    unit: Unit,
    userId: string,
    purchaseId: string,
    number: number,
  ): Promise<LockedInstallment | null>;
}
