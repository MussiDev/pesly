// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DeltaChip } from '../src/features/dashboard/components/delta-chip';
import { NetWorthCard } from '../src/features/dashboard/components/net-worth-card';
import { formatMoney } from '../src/lib/format-amount';
import { MonthNotice } from '../src/features/dashboard/components/month-notice';
import type { MonthView } from '../src/features/dashboard/dashboard-view';
import { CATALOGS, renderApp } from './support/render-app';

const { es, en } = CATALOGS;
const MINUS = '−';

function month(overrides: Partial<MonthView> = {}): MonthView {
  return {
    expenses: { value: 24000000n, change: 20 },
    income: { value: 80000000n, change: 20 },
    net: { value: 56000000n, change: -5 },
    leftOutCount: 0,
    pendingCard: { value: 0n, nextDueDate: null, leftOutCount: 0 },
    ...overrides,
  };
}

const flat = (value: string) => value.replace(/\s+/g, ' ');
const text = () => flat(document.body.textContent);
const chips = () => [...document.querySelectorAll<HTMLElement>('[data-slot="badge"]')];

describe('Home hero month line', () => {
  const hero = (props: { month: MonthView; currency?: 'ARS' | 'USD' }, locale: 'es' | 'en') =>
    renderApp(
      <NetWorthCard
        locale={locale}
        currency={props.currency ?? 'ARS'}
        netWorth={{ total: 1n, reason: null, ars: 1n, usd: 0n, holdingsWithoutPrice: 0 }}
        available={{ total: 1n, reason: null, ars: 1n, usd: 0n }}
        month={props.month}
        series={{ kind: 'ready', currency: 'ARS', points: [] }}
      />,
      { locale },
    );
  const line = () => flat(document.querySelector('[data-slot="hero-month"]')?.textContent ?? '');

  it('says what was spent and what came in this month, in ARS (AC-06)', () => {
    hero({ month: month() }, 'en');

    expect(line()).toContain(
      `${en.dashboard.hero.spent} ${flat(formatMoney(24000000n, 'ARS', 'en'))}`,
    );
    expect(line()).toContain(
      `${en.dashboard.hero.income} ${flat(formatMoney(80000000n, 'ARS', 'en'))}`,
    );
    expect(line()).not.toContain(en.dashboard.month.net);
  });

  it('compares the spending with the previous month, as bad news when it rises (AC-08)', () => {
    hero({ month: month() }, 'en');

    expect(chips()).toHaveLength(1);
    expect(flat(chips()[0]?.textContent ?? '')).toContain(en.dashboard.delta.unfavorable);
    // On the navy hero the chip is an outline in the hero's text colour, for contrast.
    expect(chips()[0]?.className).toContain('text-hero-foreground');
  });

  it('prints zero with no sign and a null change without NaN (invalid input)', () => {
    hero(
      {
        month: month({
          expenses: { value: 0n, change: null },
          income: { value: 0n, change: null },
        }),
      },
      'en',
    );

    expect(line()).not.toContain('NaN');
    expect(line()).not.toContain(MINUS);
    // No previous month: no chip at all rather than a dash.
    expect(chips()).toHaveLength(0);
  });

  it('prints the amounts in USD when it is the display currency (AC-50)', () => {
    hero({ month: month(), currency: 'USD' }, 'en');

    expect(line()).toContain(flat(formatMoney(24000000n, 'USD', 'en')));
  });

  it('renders Spanish strings and amounts (AC-47)', () => {
    hero({ month: month() }, 'es');

    expect(line()).toContain(
      `${es.dashboard.hero.spent} ${flat(formatMoney(24000000n, 'ARS', 'es'))}`,
    );
    expect(text()).toContain(es.dashboard.hero.income);
  });

  it('shows no month line without a month', () => {
    renderApp(
      <NetWorthCard
        locale="en"
        currency="ARS"
        netWorth={{ total: 1n, reason: null, ars: 1n, usd: 0n, holdingsWithoutPrice: 0 }}
        available={{ total: 1n, reason: null, ars: 1n, usd: 0n }}
        series={{ kind: 'ready', currency: 'ARS', points: [] }}
      />,
      { locale: 'en' },
    );
    expect(document.querySelector('[data-slot="hero-month"]')).toBeNull();
  });
});

describe('DeltaChip', () => {
  it('reads +20% Unfavorable for expenses and +20% Favorable for income (AC-08)', () => {
    renderApp(
      <>
        <DeltaChip change={20} kind="expense" locale="en" />
        <DeltaChip change={20} kind="income" locale="en" />
      </>,
      { locale: 'en' },
    );
    const [expense, income] = chips().map((chip) => flat(chip.textContent));
    expect(expense).toContain('+20%');
    expect(expense).toContain(en.dashboard.delta.unfavorable);
    expect(income).toContain('+20%');
    expect(income).toContain(en.dashboard.delta.favorable);
  });

  it('reads a dash and the no-comparison word for a null change (AC-09)', () => {
    renderApp(<DeltaChip change={null} kind="net" locale="en" />, { locale: 'en' });
    const chip = chips()[0];
    expect(chip?.textContent).toContain('—');
    expect(chip?.textContent).toContain(en.dashboard.delta.noComparison);
    expect(chip?.textContent).not.toContain('NaN');
  });

  it('uses the success, destructive and outline variants', () => {
    renderApp(
      <>
        <DeltaChip change={5} kind="income" locale="en" />
        <DeltaChip change={5} kind="expense" locale="en" />
        <DeltaChip change={0} kind="net" locale="en" />
        <DeltaChip change={null} kind="net" locale="en" />
      </>,
      { locale: 'en' },
    );
    const [fav, unfav, zero, none] = chips();
    expect(fav?.className).toContain('text-success');
    expect(unfav?.className).toContain('text-destructive');
    expect(zero?.className).toContain('bg-card');
    expect(none?.className).toContain('bg-card');
    expect(zero?.textContent).toContain('0%');
    expect(zero?.textContent).toContain(en.dashboard.delta.noChange);
  });

  it('carries a sign or a word in every variant without any stylesheet (NFR-04)', () => {
    const words = Object.values(en.dashboard.delta);
    for (const kind of ['expense', 'income', 'net'] as const) {
      for (const change of [20, -5, 0, null]) {
        const html = renderToStaticMarkup(
          <NextIntlClientProvider locale="en" messages={en}>
            <DeltaChip change={change} kind={kind} locale="en" />
          </NextIntlClientProvider>,
        );
        const visible = html.replace(/<[^>]*>/g, '');
        expect(
          words.some((word) => visible.includes(word)),
          `${kind} ${change}`,
        ).toBe(true);
        expect(/[+−—]|0%/.test(visible), `${kind} ${change}`).toBe(true);
        expect(html).not.toContain('aria-hidden');
      }
    }
  });

  it('reads the negative sign and the right word for each kind', () => {
    renderApp(
      <>
        <DeltaChip change={-5} kind="expense" locale="en" />
        <DeltaChip change={-5} kind="net" locale="en" />
      </>,
      { locale: 'en' },
    );
    const [expense, net] = chips().map((chip) => chip.textContent);
    expect(expense).toContain(`${MINUS}5%`);
    expect(expense).toContain(en.dashboard.delta.favorable);
    expect(net).toContain(en.dashboard.delta.unfavorable);
  });

  it('renders Spanish words (AC-47)', () => {
    renderApp(<DeltaChip change={20} kind="expense" locale="es" />, { locale: 'es' });
    expect(text()).toContain(es.dashboard.delta.unfavorable);
  });
});

describe('MonthNotice', () => {
  it('shows the count and the reason when shares are left out (AC-32)', () => {
    renderApp(<MonthNotice count={3} />, { locale: 'en' });
    const note = screen.getByRole('note');
    expect(within(note).getByText(/3 shares or installments are left out/)).toBeTruthy();
    expect(note.textContent).toContain(en.dashboard.month.leftOutReason);
  });

  it('shows nothing and no error for a count of 0 (AC-32)', () => {
    const { container } = renderApp(<MonthNotice count={0} />, { locale: 'en' });
    expect(container.textContent).toBe('');
  });

  it('renders in Spanish', () => {
    renderApp(<MonthNotice count={1} />, { locale: 'es' });
    expect(text()).toContain(es.dashboard.month.leftOutReason);
  });
});
