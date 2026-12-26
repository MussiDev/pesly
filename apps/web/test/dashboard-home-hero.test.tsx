// @vitest-environment happy-dom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { HomeHero } from '../src/features/dashboard/components/home-hero';
import type { DashboardView } from '../src/features/dashboard/dashboard-view';
import { formatMoney } from '../src/lib/format-amount';
import { HIDDEN_AMOUNT } from '../src/lib/hidden-amounts';
import { dashboardView } from './support/dashboard-view';
import { CATALOGS, renderApp } from './support/render-app';

const { en, es } = CATALOGS;
const text = (node: Element | null) => (node?.textContent ?? '').replace(/\s+/g, ' ');
const money = (value: bigint, currency: 'ARS' | 'USD', locale: 'es' | 'en' = 'en') =>
  formatMoney(value, currency, locale).replace(/\s+/g, ' ');
const figure = () => text(document.querySelector('[data-slot="hero-figure"]'));
const second = () => text(document.querySelector('[data-slot="hero-second"]'));
const open = (tab: keyof typeof en.dashboard.hero.tabs) => {
  fireEvent.click(screen.getByRole('tab', { name: en.dashboard.hero.tabs[tab] }));
};
const hero = (over: Partial<DashboardView> = {}, locale: 'es' | 'en' = 'en') =>
  renderApp(<HomeHero locale={locale} view={dashboardView(over)} />, { locale });

beforeEach(() => {
  window.localStorage.clear();
});

describe('HomeHero', () => {
  it('opens on the whole available money and what is left after the week (AC-01, AC-18)', () => {
    hero();
    expect(figure()).toBe(money(67000000n, 'ARS'));
    expect(second()).toBe(`${en.dashboard.hero.left}${money(62500000n, 'ARS')}`);
    expect(screen.getByRole('heading').textContent).toBe(en.dashboard.hero.label.total);
  });

  it('says how much is missing when the week costs more than there is', () => {
    hero({ dueSoon: { total: 70000000n, ars: 70000000n, usd: 0n } });
    expect(second()).toBe(`${en.dashboard.hero.short}${money(3000000n, 'ARS')}`);
  });

  it('shows each currency on its own tab, never added up (AC-04)', () => {
    hero();
    open('ars');
    expect(figure()).toBe(money(60000000n, 'ARS'));
    expect(second()).toContain(money(55500000n, 'ARS'));
    open('usd');
    expect(figure()).toBe(money(50000n, 'USD'));
    // US$ 500 at 1,400 pesos.
    expect(second()).toBe(`${en.dashboard.hero.inPesos}${money(70000000n, 'ARS')}`);
  });

  it('shows what is invested, with the available on top, and what has no price (AC-31)', () => {
    hero({ investments: { total: 2800000n, ars: 0n, usd: 20000n, holdingsWithoutPrice: 3 } });
    expect(screen.queryByRole('note')).toBeNull();
    open('investments');
    expect(figure()).toBe(money(2800000n, 'ARS'));
    expect(second()).toBe(`${en.dashboard.hero.withAvailable}${money(69800000n, 'ARS')}`);
    expect(screen.getByRole('note').textContent).toContain('3 holdings');
    expect(
      screen
        .getByRole('link', { name: en.dashboard.hero.actions.investments })
        .getAttribute('href'),
    ).toBe('/en/investments');
  });

  it('with no rate says so instead of a total, and the parts stay a tab away (AC-05, AC-21)', () => {
    hero({
      available: { total: null, ars: 5n, usd: 7n },
      dueSoon: { total: null, ars: 0n, usd: 0n },
      investments: { total: null, ars: 0n, usd: 1n, holdingsWithoutPrice: 0 },
      rate: null,
    });
    expect(screen.getByText(en.dashboard.hero.conversionUnavailable)).toBeDefined();
    expect(figure()).toBe('');
    expect(second()).toBe('');
    open('usd');
    expect(figure()).toBe(money(7n, 'USD'));
    expect(second()).toBe('');
    open('investments');
    expect(screen.getByText(en.dashboard.hero.conversionUnavailable)).toBeDefined();
  });

  it('prints zero with no sign, and USD as the display currency (AC-50)', () => {
    hero({
      currency: 'USD',
      available: { total: 0n, ars: 0n, usd: 0n },
      dueSoon: { total: 0n, ars: 0n, usd: 0n },
    });
    expect(figure()).toBe(money(0n, 'USD'));
    expect(second()).toBe(`${en.dashboard.hero.left}${money(0n, 'USD')}`);
  });

  it('names the rate behind the conversion and links to where it is changed', () => {
    hero();
    const rate = screen.getByRole('link', { name: /Blue/ });
    expect(text(rate)).toBe(`Blue ${money(140000n, 'ARS')}`);
    expect(rate.getAttribute('href')).toBe('/en/settings/profile');
    open('ars');
    expect(screen.queryByRole('link', { name: /Blue/ })).toBeNull();
  });

  it('records a movement in one tap; dollars offer the exchange', () => {
    hero();
    const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(href(en.dashboard.hero.actions.expense)).toBe('/en/movements/new?type=expense');
    expect(href(en.dashboard.hero.actions.income)).toBe('/en/movements/new?type=income');
    expect(href(en.dashboard.hero.actions.transfer)).toBe('/en/movements/new?type=transfer');
    open('usd');
    expect(href(en.dashboard.hero.actions.exchange)).toBe('/en/movements/new?type=exchange');
  });

  it('moves between the tabs with the keyboard and names its panel (NFR-08)', () => {
    hero();
    const list = screen.getByRole('tablist');
    const selected = () => screen.getByRole('tab', { selected: true });
    const press = (key: string) => {
      fireEvent.keyDown(list, { key });
    };
    press('ArrowRight');
    expect(selected().textContent).toBe(en.dashboard.hero.tabs.ars);
    expect(document.activeElement).toBe(selected());
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(selected().id);
    press('End');
    expect(selected().textContent).toBe(en.dashboard.hero.tabs.investments);
    press('ArrowRight');
    expect(selected().textContent).toBe(en.dashboard.hero.tabs.total);
    press('ArrowLeft');
    expect(selected().textContent).toBe(en.dashboard.hero.tabs.investments);
    press('Home');
    expect(selected().textContent).toBe(en.dashboard.hero.tabs.total);
    press('a');
    expect(selected().textContent).toBe(en.dashboard.hero.tabs.total);
  });

  it('hides every amount with the eye and brings them back', () => {
    hero();
    fireEvent.click(screen.getByRole('button', { name: en.app.amounts.hide }));
    expect(figure()).toBe(HIDDEN_AMOUNT);
    expect(second()).toContain(HIDDEN_AMOUNT);
    fireEvent.click(screen.getByRole('button', { name: en.app.amounts.show }));
    expect(figure()).toBe(money(67000000n, 'ARS'));
  });

  it('renders Spanish strings and separators (AC-47)', () => {
    hero({ available: { total: 123456n, ars: 123456n, usd: 0n } }, 'es');
    expect(figure()).toBe(money(123456n, 'ARS', 'es'));
    expect(screen.getByText(es.dashboard.hero.label.total)).toBeDefined();
  });
});
