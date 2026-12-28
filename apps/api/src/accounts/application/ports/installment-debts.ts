import type { AccessScope } from '../../../shared/access';

/** Card installments still to be charged: closed statements are already in the account balance. */
export interface InstallmentDebts {
  /** The caller's installments in statements not yet closed, in minor units, by card account id. */
  totalsByAccount(scope: AccessScope): Promise<ReadonlyMap<string, bigint>>;
}
