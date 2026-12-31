import { ACCOUNT_CURRENCIES, type BalancesResponse } from '@pesly/shared';
import type { OwnBalanceLine } from '../components/own-balance-summary';

/** The caller's balance per currency; zero in one they never took part in. */
export function ownBalanceLines(
  balances: BalancesResponse,
  selfMemberId: string,
): OwnBalanceLine[] {
  return ACCOUNT_CURRENCIES.map((currency) => ({
    currency,
    balance: BigInt(
      balances[currency].members.find((member) => member.memberId === selfMemberId)?.balance ?? '0',
    ),
  }));
}
