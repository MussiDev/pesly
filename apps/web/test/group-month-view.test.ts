import type { GroupExpenseSummaryResponse, SettlementResponse } from '@pesly/shared';
import { describe, expect, it } from 'vitest';
import { buildGroupMonthView } from '../src/features/groups/detail/group-month-view';
import { settlementFixture } from './support/group-month-routes';

const ANA = '11111111-1111-4111-8111-111111111111';
const BRUNO = '22222222-2222-4222-8222-222222222222';
const DIEGO = '44444444-4444-4444-8444-444444444444';
const NOBODY = '99999999-9999-4999-8999-999999999999';

const category = (id: string, name: string) => ({
  id,
  defaultKey: null,
  name,
  icon: 'home' as const,
  color: 'blue' as const,
  archivedAt: null,
});

const GROUP = {
  selfMemberId: ANA,
  members: [
    {
      id: ANA,
      displayName: 'Ana',
      isGhost: false,
      role: 'admin' as const,
      joinedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: BRUNO,
      displayName: null,
      isGhost: false,
      role: 'member' as const,
      joinedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  formerMembers: [{ id: DIEGO, displayName: 'Diego', leftAt: '2026-10-05T00:00:00.000Z' }],
};

const LABELS = {
  language: 'es' as const,
  uncategorizedLabel: 'Sin categoría',
  unnamedLabel: 'Sin nombre',
};

const settlement = (
  id: string,
  fromMemberId: string,
  toMemberId: string,
  amount: string,
  currency: 'ARS' | 'USD' = 'ARS',
): SettlementResponse => settlementFixture({ id, fromMemberId, toMemberId, amount, currency });

const SUMMARY: GroupExpenseSummaryResponse = {
  from: '2026-10-01T00:00:00.000Z',
  to: '2026-10-31T23:59:59.999Z',
  currencies: [
    {
      currency: 'ARS',
      total: '10000',
      count: 5,
      categories: [
        { categoryId: 'c1', total: '4000', count: 2 },
        { categoryId: 'c2', total: '3000', count: 1 },
        { categoryId: 'c3', total: '2000', count: 1 },
        { categoryId: 'c4', total: '1000', count: 1 },
      ],
      payers: [
        { memberId: ANA, total: '7500', count: 3 },
        { memberId: DIEGO, total: '2000', count: 1 },
        { memberId: NOBODY, total: '500', count: 1 },
      ],
    },
  ],
  categories: [
    category('c1', 'Súper'),
    category('c2', 'Alquiler'),
    category('c3', 'Luz'),
    category('c4', 'Gas'),
  ],
};

describe('buildGroupMonthView', () => {
  it('names who paid, marks the user, and gives each a share of the currency total', () => {
    const view = buildGroupMonthView(SUMMARY, [], false, GROUP, LABELS);

    const ars = view.currencies[0];
    expect(ars?.total).toBe(10000n);
    expect(ars?.payers.map((payer) => [payer.name, payer.isSelf, payer.shareBasisPoints])).toEqual([
      ['Ana', true, 7500],
      ['Diego', false, 2000],
      ['Sin nombre', false, 500],
    ]);
  });

  it('keeps the top three categories and counts the rest', () => {
    const view = buildGroupMonthView(SUMMARY, [], false, GROUP, LABELS);

    expect(view.currencies[0]?.topCategories.map((line) => line.display.label)).toEqual([
      'Súper',
      'Alquiler',
      'Luz',
    ]);
    expect(view.currencies[0]?.otherCategories).toBe(1);
  });

  it('turns settlements into named transfers that say when the user sent or got them', () => {
    const view = buildGroupMonthView(
      { ...SUMMARY, currencies: [], categories: [] },
      [settlement('s1', ANA, BRUNO, '300'), settlement('s2', DIEGO, ANA, '50', 'USD')],
      true,
      GROUP,
      LABELS,
    );

    expect(view.currencies).toEqual([]);
    expect(view.transfersPartial).toBe(true);
    expect(view.transfers).toMatchObject([
      { id: 's1', fromSelf: true, toSelf: false, toName: 'Sin nombre', amount: 300n },
      { id: 's2', fromSelf: false, toSelf: true, fromName: 'Diego', currency: 'USD', amount: 50n },
    ]);
  });
});
