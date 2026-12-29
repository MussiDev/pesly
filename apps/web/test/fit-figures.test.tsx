// @vitest-environment happy-dom
import type { AccountResponse } from '@pesly/shared';
import { cleanup, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeroCard } from '../src/components/ui/hero-card';
import { AccountRow } from '../src/features/accounts/components/account-row';
import { AccountsHeadline } from '../src/features/accounts/components/accounts-headline';
import { HomeHero } from '../src/features/dashboard/components/home-hero';
import { CategoryChips } from '../src/features/movements/components/category-chips';
import { dashboardView } from './support/dashboard-view';
import { renderApp } from './support/render-app';

afterEach(cleanup);

const HUGE = '99999999999999999';
const figureEm = (node: Element | null | undefined) =>
  Number((node as HTMLElement | null)?.style.getPropertyValue('--figure-em'));

/** A headline figure shrinks inside its container and can never break. */
function expectFitted(node: Element | null | undefined) {
  expect(node?.className).toContain('fit-figure');
  expect(node?.className).not.toMatch(/wrap-anywhere|break-words|whitespace-normal/);
  expect(node?.closest('.\\@container')).not.toBeNull();
  expect(figureEm(node)).toBeGreaterThan(1);
}

describe('headline figures (M3)', () => {
  it('are sized by a clamp on their container and stay on one line', () => {
    const css = readFileSync(join(__dirname, '..', 'src', 'app', 'globals.css'), 'utf8');
    expect(css).toMatch(
      /@utility fit-figure \{\s*font-size: clamp\([^;]*100cqi[^;]*--figure-em[^;]*\);\s*white-space: nowrap;/,
    );
  });

  it('fits the home figure, the longer the smaller', () => {
    renderApp(<HomeHero locale="es" view={dashboardView()} />, { locale: 'es' });
    const small = document.querySelector('[data-slot="hero-figure"]');
    expectFitted(small);
    const smallEm = figureEm(small);
    cleanup();

    const total = BigInt(HUGE);
    renderApp(
      <HomeHero
        locale="es"
        view={dashboardView({ available: { total, ars: total, usd: 0n } })}
      />,
      { locale: 'es' },
    );
    expect(figureEm(document.querySelector('[data-slot="hero-figure"]'))).toBeGreaterThan(smallEm);
  });

  it('fits the figures of a hero card', () => {
    renderApp(<HeroCard label="Total" title="Total" figures={['$ 999.999.999.999,99']} />);
    expectFitted(document.querySelector('dd > span'));
  });

  it('fits the available figure of each currency in the accounts headline', () => {
    renderApp(<AccountsHeadline availableTotals={{ ARS: HUGE }} netWorthTotals={{}} />);
    const figures = document.querySelectorAll(
      '[data-slot="balance-card"] dl > div:first-child [data-slot="amount"]',
    );
    expect(figures).toHaveLength(2);
    for (const figure of figures) expectFitted(figure);
  });
});

describe('account row (M3)', () => {
  const account: AccountResponse = {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Cuenta bancaria del Banco Galicia',
    type: 'bank_account',
    currency: 'ARS',
    openingBalance: '0',
    balance: HUGE,
    includeInAvailable: true,
    archived: false,
    archivedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  it('gives the name two lines and drops the amount below it when it does not fit', () => {
    const noop = vi.fn();
    renderApp(
      <ul>
        <AccountRow
          account={account}
          pending={false}
          editing={false}
          confirmingDelete={false}
          blockedDelete={false}
          renameError={undefined}
          balanceDialog={null}
          onToggleAvailable={noop}
          onStartRename={noop}
          onCancelRename={noop}
          onRename={noop}
          onStartSetBalance={noop}
          onArchive={noop}
          onUnarchive={noop}
          onAskDelete={noop}
          onCancelDelete={noop}
          onConfirmDelete={noop}
        />
      </ul>,
    );
    const name = screen.getByText(account.name);
    expect(name.className).toContain('line-clamp-2');
    expect(name.className).not.toContain('truncate');
    const amount = document.querySelector('summary [data-slot="amount"]');
    const line = amount?.parentElement;
    expect(line?.className).toContain('flex-wrap');
    expect(line?.contains(name)).toBe(true);
    // Wider than the row itself, it shrinks instead of breaking or pushing the row.
    expectFitted(amount);
    // A second font size would fight the fitted one.
    expect(amount?.className.split(' ')).not.toContain('text-body');
  });
});

describe('category tiles (B5)', () => {
  const categories = ['Transporte', 'Entretenimiento', 'Otros gastos'].map((label) => ({
    id: label,
    label,
    icon: 'car',
    color: 'blue',
  }));

  it('never hyphenates, uses two columns when narrow and keeps the full name', () => {
    renderApp(
      <CategoryChips
        label="Category"
        categories={categories}
        defaultValue=""
        invalid={false}
        describedBy={undefined}
      />,
    );
    const tile = (name: string) => screen.getByRole('radio', { name }).closest('label');
    const grid = tile('Transporte')?.parentElement;
    expect(grid?.className).toContain('grid-cols-2');
    expect(grid?.className).toContain('min-[22.5rem]:grid-cols-4');
    expect(grid?.innerHTML).not.toContain('hyphens-auto');
    expect(tile('Transporte')?.className).not.toContain('col-span-2');
    expect(tile('Otros gastos')?.className).not.toContain('col-span-2');
    expect(tile('Entretenimiento')?.className.split(' ')).toContain('col-span-2');
  });
});
