import type { AccessScope } from '../../../shared/access';

/** The installments bought on each card account, which are not movements on it. */
export interface InstallmentDebts {
  /** Every installment of the caller's cards, in minor units, by card account id. */
  totalsByAccount(scope: AccessScope): Promise<ReadonlyMap<string, bigint>>;
}
