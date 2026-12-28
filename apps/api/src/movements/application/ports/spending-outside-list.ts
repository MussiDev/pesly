import type { AccessScope } from '../../../shared/access';
import type { MovementFilterOptions } from '../movement-filter-options';
import type { MovementSummaryRow } from './movement-summary-reader';

/**
 * What was spent (or given back) that the movement list does not hold as an expense: installment
 * purchases, the caller's group shares and card refunds (P-08), narrowed by the same filters.
 */
export interface SpendingOutsideList {
  rows(scope: AccessScope<'read'>, options: MovementFilterOptions): Promise<MovementSummaryRow[]>;
}
