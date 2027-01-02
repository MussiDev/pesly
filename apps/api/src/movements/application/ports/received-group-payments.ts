import type { ListedGroupPayment } from '@pesly/shared';
import type { AccessScope } from '../../../shared/access';
import type { MovementFilterOptions } from '../movement-filter-options';

/** A group payment that entered an account of the person; still in minor units and as an instant. */
export type GroupPaymentRow = Omit<ListedGroupPayment, 'amount' | 'occurredAt' | 'returned'> & {
  amount: bigint;
  /** The part that gives back an older debt, which is not income. */
  returned?: bigint;
  occurredAt: Date;
};

/** The group payments that raised the balance of the person's accounts, newest first. */
export interface ReceivedGroupPayments {
  list(scope: AccessScope<'read'>, options: MovementFilterOptions): Promise<GroupPaymentRow[]>;
}
