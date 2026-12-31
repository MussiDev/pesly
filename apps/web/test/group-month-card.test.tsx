// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GroupMonthCard } from '../src/features/groups/components/group-month-card';
import type { GroupMonthView } from '../src/features/groups/detail/group-month-view';
import { CATALOGS, renderApp } from './support/render-app';

const { es, en } = CATALOGS;
const GROUP_ID = '55555555-5555-4555-8555-555555555555';

const VIEW: GroupMonthView = {
  currencies: [
    {
      currency: 'ARS',
      total: 1_000_000n,
      count: 4,
      payers: [
        {
          memberId: 'a',
          name: 'Ana',
          isSelf: true,
          total: 700_000n,
          count: 3,
          shareBasisPoints: 7000,
        },
        {
          memberId: 'b',
          name: 'Bruno',
          isSelf: false,
          total: 300_000n,
          count: 1,
          shareBasisPoints: 3000,
        },
      ],
      categories: [],
      topCategories: [
        {
          key: 'c1',
          categoryIds: ['c1'],
          display: {
            id: 'c1',
            label: 'Súper',
            icon: 'home',
            color: 'blue',
            archived: false,
            known: true,
          },
          total: 600_000n,
          count: 2,
          shareBasisPoints: 6000,
        },
      ],
      otherCategories: 2,
    },
  ],
  transfers: [
    {
      id: 't1',
      currency: 'ARS',
      amount: 150_000n,
      fromName: 'Ana',
      toName: 'Bruno',
      fromSelf: true,
      toSelf: false,
      occurredAt: '2026-10-10T12:00:00.000Z',
    },
    {
      id: 't2',
      currency: 'ARS',
      amount: 20_000n,
      fromName: 'Bruno',
      toName: 'Ana',
      fromSelf: false,
      toSelf: true,
      occurredAt: '2026-10-09T12:00:00.000Z',
    },
    {
      id: 't3',
      currency: 'USD',
      amount: 500n,
      fromName: 'Bruno',
      toName: 'Carla',
      fromSelf: false,
      toSelf: false,
      occurredAt: '2026-10-08T12:00:00.000Z',
    },
  ],
  transfersPartial: false,
};

function card(
  overrides: Partial<Parameters<typeof GroupMonthCard>[0]> = {},
  locale: 'es' | 'en' = 'es',
) {
  const props = {
    groupId: GROUP_ID,
    month: '2026-10',
    currentMonth: '2026-10',
    onMonthChange: vi.fn(),
    status: 'ready' as const,
    view: VIEW,
    onRetry: vi.fn(),
    ...overrides,
  };
  renderApp(<GroupMonthCard {...props} />, { locale });
  return props;
}

describe('GroupMonthCard', () => {
  it('shows what was spent together, who put it and where it went', () => {
    card();

    const region = screen.getByRole('region', { name: /octubre de 2026/i });
    expect(within(region).getByText(es.groups.detail.month.spentTogether)).toBeDefined();
    expect(within(region).getByText('4 gastos')).toBeDefined();
    expect(within(region).getByText(es.groups.detail.month.you)).toBeDefined();
    expect(within(region).getByText('Bruno')).toBeDefined();
    expect(within(region).getByText('Súper')).toBeDefined();
    expect(within(region).getByText('y 2 categorías más')).toBeDefined();
    expect(
      within(region)
        .getByRole('link', { name: es.groups.detail.month.seeExpenses })
        .getAttribute('href'),
    ).toContain(`/groups/${GROUP_ID}/expenses`);
  });

  it('says who passed money to whom, from the user point of view', () => {
    card();

    expect(screen.getByText('Le pasaste a Bruno')).toBeDefined();
    expect(screen.getByText('Bruno te pasó')).toBeDefined();
    expect(screen.getByText('Bruno le pasó a Carla')).toBeDefined();
    expect(screen.queryByText(es.groups.detail.month.transfersPartial)).toBeNull();
  });

  it('warns when older payments of the month may be missing, and when none moved', () => {
    card({ view: { ...VIEW, transfers: [], transfersPartial: true } });

    expect(screen.getByText(es.groups.detail.month.noTransfers)).toBeDefined();
    expect(screen.getByText(es.groups.detail.month.transfersPartial)).toBeDefined();
  });

  it('says so when the month has no expenses and no payments', () => {
    card({ view: { currencies: [], transfers: [], transfersPartial: false } });

    expect(screen.getByText(es.groups.detail.month.empty)).toBeDefined();
    expect(screen.queryByText(es.groups.detail.month.whoPaid)).toBeNull();
  });

  it('steps back a month and never past the current one', async () => {
    const props = card();

    expect(
      screen.getByRole('button', { name: es.groups.detail.month.next }).hasAttribute('disabled'),
    ).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: es.groups.detail.month.previous }));
    expect(props.onMonthChange).toHaveBeenCalledWith('2026-09');
  });

  it('steps forward from an older month, across a year', async () => {
    const props = card({ month: '2025-12' });

    await userEvent.click(screen.getByRole('button', { name: es.groups.detail.month.next }));
    expect(props.onMonthChange).toHaveBeenCalledWith('2026-01');
  });

  it('shows the loading state', () => {
    card({ status: 'loading', view: undefined });
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('retries a failed month', async () => {
    const props = card({ status: 'failed', view: undefined });

    await userEvent.click(screen.getByRole('button', { name: es.app.retry }));
    expect(props.onRetry).toHaveBeenCalledOnce();
  });

  it('speaks English with the English catalog', () => {
    card({}, 'en');

    expect(screen.getByRole('region', { name: /october 2026/i })).toBeDefined();
    expect(screen.getByText('You paid Bruno')).toBeDefined();
    expect(screen.getByText('Bruno paid you')).toBeDefined();
    expect(screen.getByText(en.groups.detail.month.whoPaid)).toBeDefined();
  });
});
