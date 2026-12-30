import type { AccessScope } from '../../../shared/access';
import type { CreditCard } from '../../domain/credit-card';
import type { CardReceipts, ReceivedPayment } from '../../domain/statement-payment';

/**
 * What the card has received, in minor units per currency: the transfers whose destination is one
 * of its linked accounts and the statements marked as already paid (spec D2), apart by the
 * statement they pay when it is known. The movements module implements it.
 */
export interface CardPayments {
  receivedByCard(scope: AccessScope, card: CreditCard): Promise<CardReceipts>;
  /** The same movements one by one. */
  listByCard(scope: AccessScope, card: CreditCard): Promise<ReceivedPayment[]>;
}
