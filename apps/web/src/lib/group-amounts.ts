import type { GroupAmountsResponse } from '@pesly/shared';

/** What the groups add to a period, in minor units. */
export type GroupAmounts = Record<keyof GroupAmountsResponse, bigint>;

/** Zeros when the answer names none, as the previous release does. */
export function toGroupAmounts(response?: GroupAmountsResponse): GroupAmounts {
  return {
    paidForOthers: BigInt(response?.paidForOthers ?? '0'),
    received: BigInt(response?.received ?? '0'),
    returned: BigInt(response?.returned ?? '0'),
    compensated: BigInt(response?.compensated ?? '0'),
    withoutAccount: BigInt(response?.withoutAccount ?? '0'),
  };
}

export function addGroupAmounts(all: readonly GroupAmounts[]): GroupAmounts {
  const total = toGroupAmounts();
  for (const amounts of all) {
    total.paidForOthers += amounts.paidForOthers;
    total.received += amounts.received;
    total.returned += amounts.returned;
    total.compensated += amounts.compensated;
    total.withoutAccount += amounts.withoutAccount;
  }
  return total;
}
