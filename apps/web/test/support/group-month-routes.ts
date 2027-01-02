import type { SettlementResponse } from '@pesly/shared';
import { askedSince } from '../../src/features/groups/received-payment/use-unplaced-payments';
import { currentMonth, monthBounds } from '../../src/features/groups/category-views/months';

/** The two calls the group detail makes for its month card, for the current month in UTC. */
export function groupMonthKeys(groupId: string, month = currentMonth(new Date(), 'UTC')) {
  const { from, to } = monthBounds(month, 'UTC');
  const query = new URLSearchParams({ from, to });
  return {
    summary: `GET /groups/${groupId}/expenses/summary?${query.toString()}`,
    settlements: `GET /groups/${groupId}/settlements?limit=50`,
    from,
    to,
  };
}

/** The call that asks which received payments have no account yet. */
export const missingAccountKey = (groupId: string): string =>
  `GET /groups/${groupId}/settlements?limit=20&from=${encodeURIComponent(askedSince(new Date()))}&missingAccount=true`;

/** Empty answers for the month card, so tests about other sections can ignore it. */
export function emptyGroupMonthRoutes(groupId: string) {
  const keys = groupMonthKeys(groupId);
  return {
    [keys.summary]: {
      status: 200,
      body: { from: keys.from, to: keys.to, currencies: [], categories: [] },
    },
    [keys.settlements]: { status: 200, body: { items: [], nextCursor: null, totals: [] } },
  };
}

/** A cash settlement as the API sends it. */
export function settlementFixture(
  overrides: Partial<SettlementResponse> & Pick<SettlementResponse, 'id'>,
): SettlementResponse {
  return {
    groupId: '55555555-5555-4555-8555-555555555555',
    fromMemberId: '11111111-1111-4111-8111-111111111111',
    toMemberId: '22222222-2222-4222-8222-222222222222',
    currency: 'ARS',
    amount: '1000',
    legs: [],
    occurredAt: '2026-10-10T12:00:00.000Z',
    createdByMemberId: '11111111-1111-4111-8111-111111111111',
    accountId: null,
    rate: null,
    rateSource: null,
    rateType: null,
    createdAt: '2026-10-10T12:00:00.000Z',
    version: 1,
    ...overrides,
  };
}
