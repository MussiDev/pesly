// @vitest-environment happy-dom
import type { CategoryResponse, MovementSummaryRow } from '@pesly/shared';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import es from '../messages/es.json';
import {
  MovementSummary,
  type MovementSummaryProps,
} from '../src/features/movements/components/movement-summary';
import {
  MovementPeriodPicker,
  type MovementPeriodPickerProps,
} from '../src/features/movements/components/movement-period-picker';
import { periodOf, periodRange } from '../src/features/movements/movement-period';
import { movementSummaryView } from '../src/features/movements/movement-summary-view';

afterEach(cleanup);

const CATALOGS = { es, en } as const;

function renderIntl(ui: ReactElement, locale: 'es' | 'en' = 'es') {
  return render(
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={CATALOGS[locale]}>
      {ui}
    </NextIntlClientProvider>,
  );
}

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
const FOOD = uuid(1);
const GROCERIES = uuid(2);
const RESTAURANTS = uuid(3);
const TRANSPORT = uuid(4);
const SALARY = uuid(5);

function category(overrides: Partial<CategoryResponse> & { id: string }): CategoryResponse {
  return {
    kind: 'expense',
    parentId: null,
    key: null,
    name: 'Categoría',
    icon: 'receipt',
    color: 'blue',
    archived: false,
    archivedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const CATEGORIES = [
  category({ id: FOOD, name: 'Comida', icon: 'utensils', color: 'orange' }),
  category({ id: GROCERIES, name: 'Súper', parentId: FOOD }),
  category({ id: RESTAURANTS, name: 'Restaurantes', parentId: FOOD }),
  category({ id: TRANSPORT, name: 'Transporte' }),
  category({ id: SALARY, name: 'Sueldo', kind: 'income' }),
];

function row(
  categoryId: string | null,
  amount: string,
  overrides: Partial<MovementSummaryRow> = {},
): MovementSummaryRow {
  return { categoryId, currency: 'ARS', type: 'expense', amount, count: 1, ...overrides };
}

const ROWS = [
  row(GROCERIES, '300000', { count: 3 }),
  row(RESTAURANTS, '100000'),
  row(TRANSPORT, '200000', { count: 2 }),
  row(TRANSPORT, '1500', { currency: 'USD' }),
  row(SALARY, '900000', { type: 'income' }),
];

describe('periodRange and periodOf', () => {
  it('turns a month or the whole history into local days of the user calendar', () => {
    expect(periodRange({ kind: 'all' })).toEqual({ from: undefined, to: undefined });
    expect(periodRange({ kind: 'month', month: '2026-10' })).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
    });
    expect(periodRange({ kind: 'month', month: '2025-12' })).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
    });
    // A leap February.
    expect(periodRange({ kind: 'month', month: '2028-02' })).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
  });

  it('recognizes a whole month in the filters and calls anything else custom', () => {
    expect(periodOf({})).toEqual({ kind: 'all' });
    expect(periodOf({ from: '2026-10-01', to: '2026-10-31' })).toEqual({
      kind: 'month',
      month: '2026-10',
    });
    expect(periodOf({ from: '2024-02-01', to: '2024-02-29' })).toEqual({
      kind: 'month',
      month: '2024-02',
    });
    expect(periodOf({ from: '2026-10-05' })).toEqual({ kind: 'custom' });
    expect(periodOf({ to: '2026-10-31' })).toEqual({ kind: 'custom' });
    expect(periodOf({ from: '2026-10-01', to: '2026-10-15' })).toEqual({ kind: 'custom' });
    expect(periodOf({ from: '2026-10-01', to: '2026-11-30' })).toEqual({ kind: 'custom' });
  });
});

describe('movementSummaryView', () => {
  const options = {
    language: 'es' as const,
    selectedCategoryId: undefined,
    breakdown: 'expense' as const,
  };

  it('adds up expenses and incomes per currency, pesos first, never across currencies', () => {
    const view = movementSummaryView(ROWS, CATEGORIES, options);

    expect(view.expense).toEqual([
      { currency: 'ARS', amount: 600000n },
      { currency: 'USD', amount: 1500n },
    ]);
    expect(view.income).toEqual([{ currency: 'ARS', amount: 900000n }]);
  });

  it('adds what came back from the groups to the income, and keeps what others owe apart', () => {
    const amounts = {
      currency: 'ARS' as const,
      paidForOthers: '38000000',
      received: '50000',
      returned: '2000000',
      compensated: '0',
      withoutAccount: '0',
    };
    const view = movementSummaryView(ROWS, CATEGORIES, { ...options, fromGroups: [amounts] });

    expect(view.expense[0]).toEqual({ currency: 'ARS', amount: 600000n });
    expect(view.income).toEqual([{ currency: 'ARS', amount: 950000n }]);
    expect(view.paidForOthers).toEqual([{ currency: 'ARS', amount: 38000000n }]);

    renderIntl(
      <MovementSummary
        locale="es"
        state={{ kind: 'ready', view }}
        onSelectCategory={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByText('Deuda de otras personas')).toBeDefined();
    const note = screen.getByRole('note').textContent;
    expect(note).toMatch(/Los ingresos incluyen \$\s500 que te devolvieron en grupos/);
    expect(note).toMatch(/\$\s20\.000 de grupos que no suman.*1 de enero de 2027/);
  });

  it('adds subcategories into their parent and sorts by the pesos spent', () => {
    const view = movementSummaryView(ROWS, CATEGORIES, options);

    // Shares of the pesos spent (400000 + 200000), in basis points.
    expect(view.categories.map((entry) => [entry.label, entry.count, entry.basisPoints])).toEqual([
      ['Comida', 4, 6666],
      ['Transporte', 3, 3333],
    ]);
    expect(view.leadCurrency).toBe('ARS');
    expect(view.breakdownTotal).toBe(600000n);
    expect(view.categories[1]?.amounts).toEqual([
      { currency: 'ARS', amount: 200000n },
      { currency: 'USD', amount: 1500n },
    ]);
  });

  it('shows each subcategory on its own once its parent is the chosen category', () => {
    const view = movementSummaryView(
      [row(GROCERIES, '300000'), row(RESTAURANTS, '100000'), row(FOOD, '50000')],
      CATEGORIES,
      { ...options, selectedCategoryId: FOOD },
    );

    expect(view.categories.map((entry) => entry.label)).toEqual([
      'Súper',
      'Restaurantes',
      'Comida',
    ]);
  });

  it('keeps a chosen subcategory as itself instead of its parent', () => {
    const view = movementSummaryView([row(GROCERIES, '300000')], CATEGORIES, {
      ...options,
      selectedCategoryId: GROCERIES,
    });

    expect(view.categories.map((entry) => entry.id)).toEqual([GROCERIES]);
  });

  it('breaks incomes down instead when asked, and keeps unknown categories without a name', () => {
    const view = movementSummaryView(
      [row(SALARY, '900000', { type: 'income' }), row(uuid(99), '5000', { type: 'income' })],
      CATEGORIES,
      { ...options, breakdown: 'income' },
    );

    expect(view.breakdown).toBe('income');
    expect(view.categories.map((entry) => [entry.id, entry.label])).toEqual([
      [SALARY, 'Sueldo'],
      [uuid(99), undefined],
    ]);
  });

  it('is empty, with no share to divide by, when nothing matches', () => {
    const view = movementSummaryView([], CATEGORIES, options);

    expect(view).toEqual({
      expense: [],
      income: [],
      paidForOthers: [],
      groups: [],
      breakdown: 'expense',
      leadCurrency: undefined,
      breakdownTotal: 0n,
      categories: [],
    });
  });

  it('measures the shares in dollars when nothing was in pesos', () => {
    const view = movementSummaryView(
      [
        row(TRANSPORT, '1500', { currency: 'USD' }),
        row(FOOD, '1000', { currency: 'USD', count: 4 }),
      ],
      CATEGORIES,
      options,
    );

    expect(view.leadCurrency).toBe('USD');
    expect(view.categories.map((entry) => [entry.label, entry.basisPoints])).toEqual([
      ['Transporte', 6000],
      ['Comida', 4000],
    ]);
  });
});

function summary(overrides: Partial<MovementSummaryProps> = {}) {
  const props: MovementSummaryProps = {
    locale: 'es',
    state: {
      kind: 'ready',
      view: movementSummaryView(ROWS, CATEGORIES, {
        language: 'es',
        selectedCategoryId: undefined,
        breakdown: 'expense',
      }),
    },
    onSelectCategory: vi.fn(),
    onRetry: vi.fn(),
    ...overrides,
  };
  renderIntl(<MovementSummary {...props} />);
  return props;
}

function picker(overrides: Partial<MovementPeriodPickerProps> = {}) {
  const props: MovementPeriodPickerProps = {
    locale: 'es',
    period: { kind: 'all' },
    currentMonth: '2026-10',
    onPeriodChange: vi.fn(),
    ...overrides,
  };
  renderIntl(<MovementPeriodPicker {...props} />);
  return props;
}

describe('MovementPeriodPicker', () => {
  it('marks the whole history and offers to step into the months', async () => {
    const props = picker({ period: { kind: 'all' } });

    const group = screen.getByRole('group', { name: es.movements.summary.period });
    const all = within(group).getByRole('button', { name: es.movements.summary.periods.all });
    expect(all.getAttribute('aria-pressed')).toBe('true');
    const month = within(group).getByRole('button', {
      name: es.movements.summary.periods.byMonth,
    });
    expect(month.getAttribute('aria-pressed')).toBe('false');

    await userEvent.click(month);
    expect(props.onPeriodChange).toHaveBeenLastCalledWith({ kind: 'month', month: '2026-10' });
    await userEvent.click(
      within(group).getByRole('button', { name: es.movements.summary.periods.previous }),
    );
    expect(props.onPeriodChange).toHaveBeenLastCalledWith({ kind: 'month', month: '2026-09' });
    // From the whole history there is no later month than the current one.
    expect(
      within(group)
        .getByRole('button', { name: es.movements.summary.periods.next })
        .hasAttribute('disabled'),
    ).toBe(true);
  });

  it('steps between months from the chosen one and goes back to the whole history', async () => {
    const props = picker({ period: { kind: 'month', month: '2026-08' } });

    const group = screen.getByRole('group', { name: es.movements.summary.period });
    expect(
      within(group)
        .getByRole('button', { name: /agosto/i })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    await userEvent.click(
      within(group).getByRole('button', { name: es.movements.summary.periods.next }),
    );
    expect(props.onPeriodChange).toHaveBeenLastCalledWith({ kind: 'month', month: '2026-09' });
    await userEvent.click(
      within(group).getByRole('button', { name: es.movements.summary.periods.previous }),
    );
    expect(props.onPeriodChange).toHaveBeenLastCalledWith({ kind: 'month', month: '2026-07' });
    await userEvent.click(
      within(group).getByRole('button', { name: es.movements.summary.periods.all }),
    );
    expect(props.onPeriodChange).toHaveBeenLastCalledWith({ kind: 'all' });
  });

  it('never steps past the current month', () => {
    picker({ period: { kind: 'month', month: '2026-10' } });

    const next = screen.getByRole('button', { name: es.movements.summary.periods.next });
    expect(next.hasAttribute('disabled')).toBe(true);
  });

  it('names a custom range without offering it as a choice', () => {
    picker({ period: { kind: 'custom' } });

    const custom = screen.getByRole('button', { name: es.movements.summary.periods.custom });
    expect(custom.hasAttribute('disabled')).toBe(true);
    // No month is chosen: the month button says what it does, unpressed.
    expect(
      screen
        .getByRole('button', { name: es.movements.summary.periods.byMonth })
        .getAttribute('aria-pressed'),
    ).toBe('false');
  });

  it('speaks English with the English catalog', () => {
    renderIntl(
      <MovementPeriodPicker
        locale="en"
        period={{ kind: 'all' }}
        currentMonth="2026-10"
        onPeriodChange={vi.fn()}
      />,
      'en',
    );

    expect(
      screen.getByRole('button', { name: en.movements.summary.periods.previous }),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: en.movements.summary.periods.byMonth }),
    ).toBeDefined();
  });
});

describe('MovementSummary', () => {
  it('shows what was spent and earned and where it went', () => {
    summary();

    const region = screen.getByRole('region', { name: es.movements.summary.title });
    expect(within(region).getAllByText(es.movements.summary.spent).length).toBeGreaterThan(0);
    expect(within(region).getAllByText(es.movements.summary.earned).length).toBeGreaterThan(0);
    expect(within(region).getAllByText(/6\.000/).length).toBeGreaterThan(0);
    expect(within(region).getAllByText(/9\.000/).length).toBeGreaterThan(0);
    // The ring draws an arc per category and its legend prints the shares.
    expect(document.querySelectorAll('circle[data-segment]')).toHaveLength(2);
    expect(screen.getByText('67%')).toBeDefined();
    expect(screen.getByRole('heading', { name: es.movements.summary.byCategory })).toBeDefined();
    expect(screen.getByText('4 movimientos')).toBeDefined();
  });

  it('folds where the money went until asked, so the list stays near the top', async () => {
    summary();

    const heading = screen.getByRole('heading', { name: es.movements.summary.byCategory });
    const details = heading.closest('details');
    expect(details?.open).toBe(false);
    const toggle = heading.closest('summary');
    if (toggle !== null) await userEvent.click(toggle);
    expect(details?.open).toBe(true);
  });

  it('keeps the breakdown open while a category is chosen', () => {
    summary({ selectedCategory: { id: FOOD, label: 'Comida' } });

    const heading = screen.getByRole('heading', { name: es.movements.summary.bySubcategory });
    expect(heading.closest('details')?.open).toBe(true);
  });

  it('filters by a category when its row is chosen', async () => {
    const props = summary();

    await userEvent.click(screen.getByRole('button', { name: 'Ver solo Transporte' }));

    expect(props.onSelectCategory).toHaveBeenCalledWith(TRANSPORT);
  });

  it('heads a chosen category with its total and count, and goes back to every category', async () => {
    const onClearCategory = vi.fn();
    summary({
      selectedCategory: { id: FOOD, label: 'Comida' },
      onClearCategory,
      state: {
        kind: 'ready',
        view: movementSummaryView(
          [row(GROCERIES, '300000', { count: 2 }), row(RESTAURANTS, '100000')],
          CATEGORIES,
          { language: 'es', selectedCategoryId: FOOD, breakdown: 'expense' },
        ),
      },
    });

    expect(screen.getByRole('heading', { name: 'Comida' })).toBeDefined();
    expect(screen.getAllByText(es.movements.summary.categoryTotal).length).toBeGreaterThan(0);
    expect(screen.getByText('3')).toBeDefined();
    expect(screen.getByText(es.movements.summary.bySubcategory)).toBeDefined();
    // Each subcategory can still be opened on its own.
    expect(screen.getByRole('button', { name: 'Ver solo Súper' })).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: es.movements.summary.allCategories }));
    expect(onClearCategory).toHaveBeenCalledOnce();
  });

  it('offers no filter for movements without a category', () => {
    summary({
      state: {
        kind: 'ready',
        view: movementSummaryView([row(null, '2000')], CATEGORIES, {
          language: 'es',
          selectedCategoryId: undefined,
          breakdown: 'expense',
        }),
      },
    });

    expect(screen.getByText(es.movements.summary.uncategorized)).toBeDefined();
    expect(screen.queryByRole('button', { name: /Ver solo/ })).toBeNull();
  });

  it('filters by a category from its arc as well as its row', () => {
    const props = summary();

    fireEvent.click(document.querySelector(`circle[data-segment="${TRANSPORT}"]`) as Element);

    expect(props.onSelectCategory).toHaveBeenCalledWith(TRANSPORT);
  });

  it('switches the breakdown between expenses and income', async () => {
    const onBreakdownChange = vi.fn();
    summary({ onBreakdownChange });

    const toggle = screen.getByRole('group', { name: es.movements.summary.breakdownKind });
    await userEvent.click(
      within(toggle).getByRole('button', { name: es.movements.summary.incomes }),
    );

    expect(onBreakdownChange).toHaveBeenCalledWith('income');
  });

  it('lists five categories, then all of them on request', async () => {
    const many = [1, 2, 3, 4, 5, 6, 7].map((n) => category({ id: uuid(10 + n), name: `Cat ${n}` }));
    summary({
      state: {
        kind: 'ready',
        view: movementSummaryView(
          many.map((entry, index) => row(entry.id, String((index + 1) * 1000))),
          many,
          { language: 'es', selectedCategoryId: undefined, breakdown: 'expense' },
        ),
      },
    });

    expect(screen.getAllByRole('button', { name: /Ver solo/ })).toHaveLength(5);
    const toggle = screen.getByRole('button', { name: 'Ver las 7 categorías' });
    await userEvent.click(toggle);
    expect(screen.getAllByRole('button', { name: /Ver solo/ })).toHaveLength(7);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: es.movements.summary.showLess }));
    expect(screen.getAllByRole('button', { name: /Ver solo/ })).toHaveLength(5);
  });

  it('shows zero pesos and a note when nothing matches', () => {
    summary({
      state: {
        kind: 'ready',
        view: {
          expense: [],
          income: [],
          paidForOthers: [],
          groups: [],
          breakdown: 'income',
          leadCurrency: undefined,
          breakdownTotal: 0n,
          categories: [],
        },
      },
    });

    expect(screen.getAllByText(/0/)).toHaveLength(2);
    expect(screen.getByText(es.movements.summary.empty)).toBeDefined();
  });

  it('announces the loading state and offers a retry when the totals fail', async () => {
    summary({ state: { kind: 'loading' } });
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    cleanup();

    const props = summary({ state: { kind: 'failed' } });
    expect(screen.getByText(es.movements.summary.failed)).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: es.movements.summary.retry }));
    expect(props.onRetry).toHaveBeenCalledOnce();
  });

  it('speaks English with the English catalog', () => {
    renderIntl(
      <MovementSummary
        locale="en"
        state={{ kind: 'failed' }}
        onSelectCategory={vi.fn()}
        onRetry={vi.fn()}
      />,
      'en',
    );

    expect(screen.getByText(en.movements.summary.failed)).toBeDefined();
  });
});
