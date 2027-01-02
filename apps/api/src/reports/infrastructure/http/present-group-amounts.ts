import type { GroupAmountsResponse } from '@pesly/shared';
import type { GroupAmounts } from '../../domain/group-amounts';

export function presentGroupAmounts(amounts: GroupAmounts): GroupAmountsResponse {
  return {
    paidForOthers: amounts.paidForOthers.toString(),
    received: amounts.received.toString(),
    returned: amounts.returned.toString(),
    compensated: amounts.compensated.toString(),
    withoutAccount: amounts.withoutAccount.toString(),
  };
}
