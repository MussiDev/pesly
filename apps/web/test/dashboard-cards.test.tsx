// @vitest-environment happy-dom
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatMoney } from '../src/lib/format-amount';
import { formatShortDate } from '../src/features/credit-cards/format-dates';
import { BudgetsCard } from '../src/features/dashboard/components/budgets-card';
import { GroupsCard } from '../src/features/dashboard/components/groups-card';
import { SpendingCard } from '../src/features/dashboard/components/spending-card';
import { ToPayCard } from '../src/features/dashboard/components/to-pay-card';
import { GroupNames } from '../src/features/dashboard/containers/group-names';
import type {
  BudgetView,
  CategoryView,
  ConvertedView,
  DueItemView,
  MonthView,
} from '../src/features/dashboard/dashboard-view';
import { dashboardView } from './support/dashboard-view';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es, en } = CATALOGS;

function at<T>(items: T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`missing row ${String(index)}`);
  return item;
}

function norm(text: string): string {
  return text.replace(/\s+/g, ' ');
}

function money(value: bigint, currency: 'ARS' | 'USD', locale: 'es' | 'en'): string {
  return norm(formatMoney(value, currency, locale));
}

const FOOD: CategoryView = { key: 'food', label: 'Food', amount: 12000000n, share: 60 };
const TRANSPORT: CategoryView = {
  key: 'transport',
  label: 'Transport',
  amount: 8000000n,
  share: 40,
};

function budget(over: Partial<BudgetView> & { id: string }): BudgetView {
  return {
    name: `Budget ${over.id}`,
    currency: 'ARS',
    percent: 50,
    status: 'on_track',
    href: `/budgets/${over.id}`,
    ...over,
  };
}

function spending(
  categories: CategoryView[],
  over: Partial<MonthView> = {},
  locale: 'es' | 'en' = 'en',
  currency: 'ARS' | 'USD' = 'ARS',
) {
  return renderApp(
    <SpendingCard
      locale={locale}
      currency={currency}
      month={{ ...dashboardView().month, ...over }}
      categories={categories}
    />,
    { locale },
  );
}

describe('SpendingCard', () => {
  it('says what was spent this month and how it compares (AC-06, AC-08)', () => {
    const { container } = spending([FOOD]);
    expect(screen.getByRole('heading', { name: en.dashboard.spending.title })).toBeDefined();
    expect(norm(container.textContent)).toContain(money(24000000n, 'ARS', 'en'));
    expect(container.querySelector('[data-slot="badge"]')?.textContent).toContain('20%');
  });

  it('shows no comparison without a previous month, and the display currency (AC-09, AC-50)', () => {
    const { container } = spending([], { expenses: { value: 0n, change: null } }, 'es', 'USD');
    expect(container.querySelector('[data-slot="badge"]')).toBeNull();
    expect(norm(container.textContent)).toContain(money(0n, 'USD', 'es'));
    expect(container.textContent).not.toContain('NaN');
  });

  it('lists name, amount and whole share as text for each row (AC-15)', () => {
    spending([FOOD, TRANSPORT]);
    const list = screen.getByRole('list', { name: en.dashboard.spending.topLabel });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(norm(at(rows, 0).textContent)).toContain('Food');
    expect(norm(at(rows, 0).textContent)).toContain(money(12000000n, 'ARS', 'en'));
    expect(at(rows, 0).textContent).toContain('60%');
    expect(at(rows, 1).textContent).toContain('40%');
    expect(at(rows, 1).querySelector<HTMLElement>('[data-slot="share-bar"]')?.style.width).toBe(
      '40%',
    );
  });

  it('shows the three that took the most and links to the report for the rest', () => {
    spending(['a', 'b', 'c', 'd'].map((key) => ({ ...FOOD, key, label: key })));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    // The ring draws them all.
    expect(document.querySelectorAll('[data-segment]')).toHaveLength(4);
    expect(
      screen.getByRole('link', { name: en.dashboard.spending.viewReport }).getAttribute('href'),
    ).toBe('/en/reports/categories');
  });

  it("links a category to that month's spending detail; one without a link only informs", () => {
    const href = '/categories/spending?id=00000000-0000-4000-8000-000000000001&month=2026-10';
    spending([{ ...FOOD, href }, TRANSPORT]);
    const link = screen.getByRole('link', { name: /^See the expenses of Food/ });
    expect(link.getAttribute('href')).toBe(`/en${href}`);
    expect(link.className).toContain('min-h-11');
    expect(screen.queryByRole('link', { name: /Transport/ })).toBeNull();
  });

  it('never draws more parts than there are colours: the smallest share one', () => {
    spending(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((key) => ({ ...FOOD, key, label: key, share: 14 })),
    );
    expect(document.querySelectorAll('[data-segment]')).toHaveLength(5);
  });

  it('shows the no-spending message and no list for an empty list (AC-16)', () => {
    spending([]);
    expect(screen.getByText(en.dashboard.spending.empty)).toBeDefined();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('falls back to a label and says under 1% instead of 0% (AC-48, invalid input)', () => {
    spending([
      { key: 'zzz', label: '', amount: 100n, share: 100 },
      { key: 'custom', label: 'Pets '.repeat(30).trim(), amount: 100n, share: 0, underOne: true },
    ]);
    const rows = screen.getAllByRole('listitem');
    expect(at(rows, 0).textContent).toContain(en.dashboard.categories.other);
    expect(at(rows, 1).textContent).toContain('<1%');
    expect(at(rows, 1).innerHTML).toContain('wrap-anywhere');
  });
});

describe('BudgetsCard', () => {
  it('shows over, close and on track in the order received with their words (AC-17, NFR-04)', () => {
    renderApp(
      <BudgetsCard
        locale="en"
        budgets={[
          budget({ id: 'a', status: 'over', percent: 120 }),
          budget({ id: 'b', status: 'close', percent: 90 }),
          budget({ id: 'c', status: 'on_track', percent: 30 }),
        ]}
      />,
      { locale: 'en' },
    );
    const list = screen.getByRole('list', { name: en.dashboard.budgets.title });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('[data-slot="badge"]')?.textContent)).toEqual([
      'Over',
      'Close',
      'On track',
    ]);
    expect(at(rows, 0).textContent).toContain('120%');
    const link = within(at(rows, 0)).getByRole('link');
    expect(link.getAttribute('href')).toContain('/budgets/a');
    expect(link.className).toContain('min-h-11');
  });

  it('shows at most 3 budgets', () => {
    renderApp(
      <BudgetsCard locale="en" budgets={['a', 'b', 'c', 'd'].map((id) => budget({ id }))} />,
      { locale: 'en' },
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('renders a budget over 100 percent with a bar clamped to the card and wrapped name', () => {
    renderApp(
      <BudgetsCard
        locale="es"
        budgets={[budget({ id: 'a', status: 'over', percent: 340, name: 'N'.repeat(120) })]}
      />,
    );
    const row = screen.getByRole('listitem');
    expect(row.textContent).toContain('340%');
    expect(row.textContent).toContain(es.dashboard.budgets.over);
    expect(row.innerHTML).toContain('min-w-0');
    expect(row.querySelector<HTMLElement>('[data-slot="share-bar"]')?.style.width).toBe('100%');
  });
});

describe('ToPayCard', () => {
  const RENT: DueItemView = {
    key: 'payment:p1',
    kind: 'payment',
    href: '/recurring/p1',
    action: 'none',
    actionHref: null,
    overdue: false,
    name: 'Rent',
    date: '2026-10-15',
    amounts: [{ currency: 'ARS', value: 5000000n }],
    fromAvailable: true,
  };
  const VISA: DueItemView = {
    ...RENT,
    key: 'statement:s1',
    kind: 'statement',
    href: '/cards/c1',
    action: 'record',
    actionHref: '/cards/c1/payments/new?statement=s1',
    name: 'Visa',
    amounts: [
      { currency: 'ARS', value: 300n },
      { currency: 'USD', value: 12345n },
    ],
  };
  function card(
    items: DueItemView[],
    locale: 'es' | 'en' = 'en',
    dueSoon: ConvertedView = dashboardView().dueSoon,
  ) {
    return renderApp(
      <ToPayCard
        locale={locale}
        currency="ARS"
        today="2026-10-12"
        dueSoon={dueSoon}
        items={items}
        queue={[]}
      />,
      { locale },
    );
  }

  it('lists what is due with its date, name and own-currency amounts (AC-19)', () => {
    const { container } = card([RENT, VISA]);
    const rows = screen.getAllByRole('listitem');
    const first = norm(at(rows, 0).textContent);
    expect(first).toContain('Rent');
    expect(first).toContain(norm(formatShortDate('2026-10-15', 'en')));
    expect(first).toContain(money(5000000n, 'ARS', 'en'));
    expect(within(at(rows, 0)).getByRole('link').getAttribute('href')).toBe('/en/recurring/p1');
    expect(norm(at(rows, 1).textContent)).toContain(
      `${money(300n, 'ARS', 'en')} + ${money(12345n, 'USD', 'en')}`,
    );
    expect(norm(container.textContent)).toContain(money(4500000n, 'ARS', 'en'));
  });

  it('offers the one thing to do about each: record, confirm, or nothing', () => {
    card([
      VISA,
      { ...RENT, key: 'o', name: 'Gym', action: 'confirm', actionHref: '/recurring' },
      { ...RENT, key: 'a', action: 'automatic' },
    ]);
    expect(screen.getByRole('link', { name: 'I paid it: Visa' }).getAttribute('href')).toBe(
      '/en/cards/c1/payments/new?statement=s1',
    );
    expect(screen.getByRole('link', { name: 'Confirm Gym' }).getAttribute('href')).toBe(
      '/en/recurring',
    );
    expect(screen.getByText(en.dashboard.toPay.automatic)).toBeDefined();
  });

  it('says overdue, today, and what does not come out of the available money', () => {
    card([
      { ...RENT, key: '1', overdue: true, date: '2026-10-01' },
      { ...RENT, key: '2', date: '2026-10-12', fromAvailable: false },
    ]);
    const rows = screen.getAllByRole('listitem');
    expect(at(rows, 0).innerHTML).toContain('text-destructive');
    expect(at(rows, 1).textContent).toContain(en.dashboard.toPay.today);
    expect(at(rows, 1).textContent).toContain(en.dashboard.toPay.notFromAvailable);
    expect(at(rows, 0).textContent).not.toContain(en.dashboard.toPay.notFromAvailable);
  });

  it('keeps the rest behind a button that shows them all', () => {
    card(Array.from({ length: 7 }, (_, index) => ({ ...RENT, key: String(index) })));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: /7/ }));
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the nothing-due message, and no total without a rate (AC-20)', () => {
    const { container } = card([], 'en', { total: null, ars: 1n, usd: 1n });
    expect(screen.getByText(en.dashboard.toPay.empty)).toBeDefined();
    expect(screen.queryByRole('list')).toBeNull();
    expect(container.textContent).not.toContain('$');
  });

  it('falls back to the kind label for a missing name, in Spanish (invalid input, AC-47)', () => {
    card(
      [
        { ...RENT, name: null },
        { ...VISA, name: '' },
      ],
      'es',
    );
    const rows = screen.getAllByRole('listitem');
    expect(at(rows, 0).textContent).toContain(es.dashboard.toPay.payment);
    expect(at(rows, 1).textContent).toContain(es.dashboard.toPay.statement);
    expect(norm(at(rows, 0).textContent)).toContain(money(5000000n, 'ARS', 'es'));
  });
});

describe('GroupsCard', () => {
  it('shows owed to you and you owe per currency, with no difference and no zeros (AC-25)', () => {
    renderApp(
      <GroupsCard
        locale="en"
        groups={{
          owedToYou: { ARS: 3000000n, USD: 0n },
          youOwe: { ARS: 0n, USD: 5000n },
        }}
      />,
      { locale: 'en' },
    );
    const owed = screen.getByRole('group', { name: en.dashboard.groups.owedToYou });
    const owe = screen.getByRole('group', { name: en.dashboard.groups.youOwe });
    expect(norm(owed.textContent)).toContain(money(3000000n, 'ARS', 'en'));
    expect(norm(owed.textContent)).not.toContain(money(0n, 'USD', 'en'));
    expect(norm(owe.textContent)).toContain(money(5000n, 'USD', 'en'));
    expect(norm(owe.textContent)).not.toContain(money(0n, 'ARS', 'en'));
    expect(screen.getByRole('link', { name: en.dashboard.groups.open }).getAttribute('href')).toBe(
      '/en/groups',
    );
  });

  it('names the first three groups with their members', async () => {
    const { calls } = stubApi({
      'GET /groups': {
        status: 200,
        body: ['Trip', 'Flat', 'Club', 'Office'].map((name, index) => ({
          id: `g${String(index)}`,
          name,
          defaultRateType: 'blue',
          role: 'member',
          memberCount: 3,
          createdAt: '2026-10-01T12:00:00.000Z',
        })),
      },
    });
    renderApp(<GroupNames />, { locale: 'en' });
    fireEvent.click(screen.getByRole('button', { name: en.fynix.load }));

    const links = await screen.findAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/en/groups/g0',
      '/en/groups/g1',
      '/en/groups/g2',
    ]);
    expect(links[0]?.textContent).toContain('Trip');
    expect(calls).toHaveLength(1);
  });

  it('renders Spanish labels and separators (AC-47)', () => {
    renderApp(
      <GroupsCard
        locale="es"
        groups={{ owedToYou: { ARS: 3000000n, USD: 0n }, youOwe: { ARS: 0n, USD: 5000n } }}
      />,
    );
    const owed = screen.getByRole('group', { name: es.dashboard.groups.owedToYou });
    expect(norm(owed.textContent)).toContain(money(3000000n, 'ARS', 'es'));
    expect(money(0n, 'USD', 'es')).toContain('0');
  });
});
