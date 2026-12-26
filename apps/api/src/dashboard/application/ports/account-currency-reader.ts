import type { AccountCurrency } from '@pesly/shared';
import type { AccessScope } from '../../../shared/access';

export interface AgendaAccount {
  currency: AccountCurrency;
  /** The account counts as available money: a payment from it takes from what can be spent. */
  inAvailable: boolean;
}

export interface AccountCurrencyReader {
  /**
   * The currency of each of the caller's own accounts among `ids` and whether it counts as
   * available, in one statement. An id that is not the caller's is absent from the map.
   */
  accountsOf(
    scope: AccessScope,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, AgendaAccount>>;
}
