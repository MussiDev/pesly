// @vitest-environment happy-dom
import type {
  BudgetSpendingResponse,
  CreditCardResponse,
  GoalResponse,
  GroupResponse,
  PortfolioResponse,
  UpcomingItem,
} from '@pesly/shared';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { toBudgetView } from '../src/features/budgets/helpers/budget-view';
import { BudgetsHero } from '../src/features/budgets/list/budgets-list';
import { CreditCardList } from '../src/features/credit-cards/components/credit-card-list';
import { toGoalView } from '../src/features/goals/helpers/goal-view';
import { GoalsList } from '../src/features/goals/list/goals-list';
import { GroupsList, type GroupGlance } from '../src/features/groups/components/groups-list';
import { InvestmentsScreen } from '../src/features/investments/components/investments-screen';
import { RecurringHero } from '../src/features/recurring/components/recurring-hero';
import { CATALOGS, renderApp } from './support/render-app';

const { es } = CATALOGS;
const ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

/** The figures of a hero in reading order: the key ones first, then those of its rows. */
function figuresOf(label: string): string[] {
  return within(screen.getByRole('region', { name: label }))
    .getAllByRole('definition')
    .map((figure) => figure.textContent.replace(/\s+/g, ' '));
}

describe('the groups hero', () => {
  const group = (id: string): GroupResponse => ({
    id,
    name: `Group ${id.slice(0, 1)}`,
    defaultRateType: 'blue',
    role: 'admin',
    memberCount: 2,
    createdAt: '2026-10-01T00:00:00.000Z',
  });
  const glance = (...balances: GroupGlance['balances']): GroupGlance => ({ members: [], balances });
  const label = es.groups.list.hero.label;
  const groups = [group(ID), group(OTHER_ID)];

  it('adds what is owed each way over every group, per currency and never netted', () => {
    renderApp(
      <GroupsList
        groups={groups}
        partial={false}
        glances={{
          [ID]: glance({ currency: 'ARS', balance: 100000n }, { currency: 'USD', balance: -2500n }),
          [OTHER_ID]: glance(
            { currency: 'ARS', balance: -40000n },
            { currency: 'USD', balance: 500n },
          ),
        }}
      />,
    );
    expect(figuresOf(label)).toEqual(['$ 1.000', 'US$ 5', '$ 400', 'US$ 25']);
  });

  it('says zero both ways when everything is settled', () => {
    renderApp(<GroupsList groups={[group(ID)]} partial={false} glances={{ [ID]: glance() }} />);
    expect(figuresOf(label)).toEqual(['$ 0', '$ 0']);
  });

  it('error: shows no total while a balance is missing, nor when one will not come', () => {
    const { unmount } = renderApp(
      <GroupsList
        groups={groups}
        partial={false}
        glances={{ [ID]: glance({ currency: 'ARS', balance: 100000n }) }}
      />,
    );
    expect(figuresOf(label)).toEqual(['…']);
    unmount();

    renderApp(<GroupsList groups={groups} partial />);
    expect(screen.queryByRole('region', { name: label })).toBeNull();
  });
});

describe('the goals hero', () => {
  const goal = (overrides: Partial<GoalResponse>) =>
    toGoalView({
      id: ID,
      name: 'Trip',
      targetAmount: '100000',
      currency: 'ARS',
      targetDate: null,
      accountId: null,
      progress: '25000',
      percentage: 25,
      status: 'active',
      monthlyAmountNeeded: null,
      createdAt: '2026-10-06T12:00:00.000Z',
      ...overrides,
    });

  it('counts an account that two goals follow once', () => {
    renderApp(
      <GoalsList
        goals={[
          goal({ accountId: ID }),
          goal({ id: OTHER_ID, accountId: ID }),
          goal({ id: 'g-3', progress: '10000' }),
        ]}
      />,
    );
    expect(figuresOf(es.goals.list.hero.label)).toEqual(['$ 350', '0 de 3']);
  });

  it('leads with the currency that has money', () => {
    renderApp(
      <GoalsList
        goals={[
          goal({ progress: '0', percentage: 0 }),
          goal({ id: OTHER_ID, currency: 'USD', progress: '5000' }),
        ]}
      />,
    );
    expect(figuresOf(es.goals.list.hero.label)).toEqual(['US$ 50', '$ 0', '0 de 2']);
  });
});

describe('the budgets hero', () => {
  const budget = (id: string, spent: number) => {
    const spending: BudgetSpendingResponse = {
      budgetId: id,
      name: 'Food',
      currency: 'ARS',
      month: '2026-10',
      amount: '100000',
      rolloverEnabled: false,
      rolloverAmount: '0',
      available: '100000',
      spent: String(spent),
      remaining: String(100000 - spent),
      percentUsed: spent / 1000,
      thresholds: [80, 100],
      unconvertedShareCount: 0,
      unconvertedInstallmentCount: 0,
    };
    return toBudgetView(spending);
  };
  const label = es.budgets.list.hero.label;

  it('counts the budgets that went over', () => {
    renderApp(<BudgetsHero header={null} budgets={[budget(ID, 120000), budget(OTHER_ID, 100)]} />);
    expect(figuresOf(label)).toEqual(['1 excedido', '2']);
  });

  it('says so when none did', () => {
    renderApp(<BudgetsHero header={null} budgets={[budget(ID, 100)]} />);
    expect(figuresOf(label)).toEqual([es.budgets.list.hero.onTrack, '1']);
  });

  it.each([undefined, []])('error: keeps the month control with no figures (%j)', (budgets) => {
    renderApp(<BudgetsHero header={<button>month</button>} budgets={budgets} />);
    const hero = screen.getByRole('region', { name: label });
    expect(within(hero).getByRole('button', { name: 'month' })).toBeDefined();
    expect(within(hero).queryAllByRole('definition')).toEqual([]);
  });
});

describe('the recurring hero', () => {
  const item = (overrides: Partial<UpcomingItem>): UpcomingItem => ({
    kind: 'pending',
    dueDate: '2026-10-05',
    paymentId: ID,
    name: 'Rent',
    amount: '100000',
    accountId: ID,
    categoryId: ID,
    occurrenceId: OTHER_ID,
    ...overrides,
  });
  const lookups = {
    accounts: {
      [ID]: { name: 'Galicia', currency: 'ARS' as const },
      [OTHER_ID]: { name: 'Dollars', currency: 'USD' as const },
    },
    categories: {},
  };
  const label = es.recurring.hero.label;

  it('adds what is due per currency and counts what waits for a confirmation', () => {
    renderApp(
      <RecurringHero
        lookups={lookups}
        items={[
          item({}),
          item({ kind: 'overdue', amount: '50000' }),
          item({ kind: 'scheduled', accountId: OTHER_ID, amount: '999', occurrenceId: null }),
        ]}
      />,
    );
    expect(figuresOf(label)).toEqual(['$ 1.500', 'US$ 9,99', '2']);
  });

  it('error: with nothing due says zero and no count', () => {
    renderApp(<RecurringHero lookups={lookups} items={[]} />);
    expect(figuresOf(label)).toEqual(['$ 0']);
  });
});

describe('the investments hero', () => {
  const portfolio = (
    id: string,
    totals: PortfolioResponse['totals'],
    holdingsWithoutPrice = 0,
  ): PortfolioResponse => ({
    id,
    name: `Broker ${id.slice(0, 1)}`,
    createdAt: '2026-08-01T10:00:00.000Z',
    totals,
    holdingsWithoutPrice,
    holdings: [],
  });

  it('adds the portfolios per currency and says how many holdings are left out', () => {
    renderApp(
      <InvestmentsScreen
        state="loaded"
        portfolios={[
          portfolio(ID, [{ currency: 'ARS', value: '100000' }], 1),
          portfolio(OTHER_ID, [
            { currency: 'ARS', value: '50000' },
            { currency: 'USD', value: '2000' },
          ]),
        ]}
        language="es"
        timeZone="UTC"
        pending={false}
        openForm={null}
        createRevision={0}
        notice={null}
        messages={{}}
        formErrors={undefined}
        onRetry={vi.fn()}
        onOpenForm={vi.fn()}
        onCloseForm={vi.fn()}
        onCreatePortfolio={vi.fn()}
        onAddHolding={vi.fn()}
        onEditHolding={vi.fn()}
        onSetPrice={vi.fn()}
        onDeleteHolding={vi.fn()}
        onDeletePortfolio={vi.fn()}
      />,
    );
    const label = es.investments.hero.label;
    expect(figuresOf(label)).toEqual(['$ 1.500', 'US$ 20', '0']);
    expect(screen.getByRole('region', { name: label }).textContent).toMatch(/1 /);
  });
});

describe('paying a statement from the list of cards', () => {
  const card: CreditCardResponse = {
    id: ID,
    name: 'Visa',
    closingDay: 24,
    dueDay: 5,
    arsAccountId: ID,
    usdAccountId: OTHER_ID,
    debitArsAccountId: null,
    debitUsdAccountId: null,
    reminderDays: 3,
    createdAt: '2026-10-06T12:00:00.000Z',
  };
  const name = es.creditCards.list.payStatementFor.replace('{name}', 'Visa');

  it('offers it on a card that owes in either currency', () => {
    renderApp(
      <CreditCardList
        cards={[card]}
        balances={
          new Map([
            [ID, '0'],
            [OTHER_ID, '-1500'],
          ])
        }
      />,
    );
    expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(
      `/es/cards/${ID}/payments/new`,
    );
  });

  it('error: does not offer it when nothing is owed or the balances are unknown', () => {
    const { unmount } = renderApp(
      <CreditCardList cards={[card]} balances={new Map([[ID, '0']])} />,
    );
    expect(screen.queryByRole('link', { name })).toBeNull();
    unmount();
    renderApp(<CreditCardList cards={[card]} />);
    expect(screen.queryByRole('link', { name })).toBeNull();
  });
});
