import type { InstallmentGroupPart } from '@pesly/shared';
import type { AccessScope } from '../../../shared/access';

/** The group expense behind a purchase of the card, with what the others owe of it. */
export interface CardGroupPart extends Omit<InstallmentGroupPart, 'othersAmount'> {
  othersAmount: bigint;
  /** Exactly one is set: a purchase in one payment, or one installment. */
  movementId: string | null;
  installment: { purchaseId: string; number: number } | null;
}

export interface CardGroupParts {
  /** What the caller sent to a group of this card's purchases; none for a card of somebody else. */
  ofCard(scope: AccessScope, cardId: string): Promise<CardGroupPart[]>;
}
