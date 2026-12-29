import type { CreateSettlementRequest } from '@pesly/shared';
import type { GroupSettlement } from './settlement';

type ConsolidatedRequest = Extract<CreateSettlementRequest, { kind: 'consolidated' }>;

/**
 * The stored legs run from payer to payee, the requested ones from the first member named to the
 * second. An automatic rate is whatever was current then, so only its source is compared.
 */
function isSameConsolidation(stored: GroupSettlement, data: ConsolidatedRequest): boolean {
  const [first, second] = data.memberIds;
  const forward = stored.fromMemberId === first && stored.toMemberId === second;
  const backward = stored.fromMemberId === second && stored.toMemberId === first;
  if (!forward && !backward) return false;
  const sign = forward ? 1n : -1n;
  return (
    stored.legs.every((leg) => leg.amount * sign === BigInt(data.legs[leg.currency])) &&
    (data.rate === undefined
      ? stored.rateSource === 'automatic'
      : stored.rateSource === 'manual' && stored.rate === BigInt(data.rate))
  );
}

/** Whether a repeated creation request names the values the stored settlement holds. */
export function isSameSettlement(stored: GroupSettlement, data: CreateSettlementRequest): boolean {
  // Only a consolidated settlement stores a rate.
  const sameKind = (stored.rateSource === null) === (data.kind === 'single');
  return (
    sameKind &&
    stored.currency === data.currency &&
    stored.occurredAt.getTime() === new Date(data.occurredAt).getTime() &&
    stored.accountId === (data.accountId ?? null) &&
    (data.kind === 'single'
      ? stored.fromMemberId === data.fromMemberId &&
        stored.toMemberId === data.toMemberId &&
        stored.amount === BigInt(data.amount)
      : isSameConsolidation(stored, data))
  );
}
