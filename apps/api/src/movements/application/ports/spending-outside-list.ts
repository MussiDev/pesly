import type { ListedInstallmentPurchase } from '@pesly/shared';
import type { GroupAmounts, GroupLine } from '../../../reports';
import type { AccessScope } from '../../../shared/access';
import type { MovementFilterOptions } from '../movement-filter-options';
import type { MovementSummaryRow } from './movement-summary-reader';

/**
 * What was spent (or given back) that the movement list does not hold as an expense: installment
 * purchases, the caller's group shares and card refunds (P-08), narrowed by the same filters.
 */
/** A purchase the list shows; `amount` still in minor units. */
export type InstallmentPurchaseRow = Omit<ListedInstallmentPurchase, 'amount'> & { amount: bigint };

/** What the groups add for the filters, in one currency and never converted. */
export type GroupSummaryRow = GroupAmounts & { currency: 'ARS' | 'USD' };

export interface SpendingOutsideList {
  /** The installment purchases the total counts for these filters, newest first. */
  installmentPurchases(
    scope: AccessScope<'read'>,
    options: MovementFilterOptions,
  ): Promise<InstallmentPurchaseRow[]>;
  /** Which of these movements are card refunds. */
  cardRefundIds(scope: AccessScope<'read'>, movementIds: readonly string[]): Promise<string[]>;
  /** The group lines of the caller that come from a payment. */
  groupPaymentLines(scope: AccessScope<'read'>): Promise<GroupLine[]>;
  /** Per currency, what the groups add to income and net for these filters, or for those payments. */
  groupAmounts(
    scope: AccessScope<'read'>,
    options: MovementFilterOptions,
    paymentIds?: ReadonlySet<string>,
  ): Promise<GroupSummaryRow[]>;
  rows(scope: AccessScope<'read'>, options: MovementFilterOptions): Promise<MovementSummaryRow[]>;
}
