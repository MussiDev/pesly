// @vitest-environment happy-dom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HideAmountsButton } from '../src/components/hide-amounts-button';
import { ThemeProvider } from '../src/components/theme-provider';
import { Amount } from '../src/components/ui/amount';
import { HeroCard } from '../src/components/ui/hero-card';
import { offersHideAmounts } from '../src/features/shell/nav-items';
import {
  HIDDEN_AMOUNT,
  HIDDEN_AMOUNTS_KEY,
  setAmountsHidden,
  useMoneyFormatter,
} from '../src/lib/hidden-amounts';
import { CATALOGS, renderApp } from './support/render-app';

const { en } = CATALOGS;

function Sample() {
  const formatMoney = useMoneyFormatter();
  return (
    <ThemeProvider>
      <HideAmountsButton />
      <p data-testid="plain">{formatMoney(123456n, 'ARS', 'en')}</p>
      <Amount value={-500n} currency="USD" locale="en" kind="expense" directionLabel="Expense" />
    </ThemeProvider>
  );
}

const plain = () => screen.getByTestId('plain').textContent;
const amount = () => document.querySelector('[data-slot="amount"]');

beforeEach(() => {
  setAmountsHidden(false);
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('hidden amounts', () => {
  it('hides every amount, its sign and its colour, and remembers it on the device', () => {
    renderApp(<Sample />, { locale: 'en' });
    expect(plain()).toContain('1,234.56');

    fireEvent.click(screen.getByRole('button', { name: en.app.amounts.hide }));

    expect(plain()).toBe(HIDDEN_AMOUNT);
    expect(amount()?.textContent).toBe(`${HIDDEN_AMOUNT}${en.ui.hiddenAmount}`);
    expect(amount()?.getAttribute('data-kind')).toBe('neutral');
    expect(window.localStorage.getItem(HIDDEN_AMOUNTS_KEY)).toBe('1');

    fireEvent.click(screen.getByRole('button', { name: en.app.amounts.show }));
    expect(plain()).toContain('1,234.56');
    expect(window.localStorage.getItem(HIDDEN_AMOUNTS_KEY)).toBeNull();
  });

  it('opens hidden when it was left hidden', () => {
    window.localStorage.setItem(HIDDEN_AMOUNTS_KEY, '1');
    renderApp(<Sample />, { locale: 'en' });
    expect(plain()).toBe(HIDDEN_AMOUNT);
  });

  it('follows the choice made in another tab and ignores other keys', () => {
    renderApp(<Sample />, { locale: 'en' });
    window.localStorage.setItem(HIDDEN_AMOUNTS_KEY, '1');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'something-else' }));
    });
    expect(plain()).toContain('1,234.56');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: HIDDEN_AMOUNTS_KEY }));
    });
    expect(plain()).toBe(HIDDEN_AMOUNT);
    window.localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    expect(plain()).toContain('1,234.56');
  });

  it('error: with the storage blocked the choice lasts for the visit', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);
    renderApp(<Sample />, { locale: 'en' });
    fireEvent.click(screen.getByRole('button', { name: en.app.amounts.hide }));
    expect(plain()).toBe(HIDDEN_AMOUNT);
    fireEvent.click(screen.getByRole('button', { name: en.app.amounts.show }));
    expect(plain()).toContain('1,234.56');
  });

  it.each(['/movements', '/money', '/groups', '/investments', '/budgets', '/reports/net-worth'])(
    'offers the eye in the top bar on %s',
    (path) => {
      expect(offersHideAmounts(path)).toBe(true);
    },
  );

  it.each(['/', '/more', '/settings/profile', '/movements/new', undefined])(
    'does not offer it in the top bar on %s',
    (path) => {
      expect(offersHideAmounts(path)).toBe(false);
    },
  );
});

describe('HeroCard', () => {
  it('leads with the first figure, keeps the others smaller and lists the rows under it', () => {
    renderApp(
      <HeroCard
        label="Block"
        title="Total"
        header={<span>October</span>}
        figures={['$ 1,000.50', 'US$ 20']}
        rows={[
          { label: 'One', values: ['$ 3'] },
          { label: 'Many', values: ['$ 4', 'US$ 5'] },
        ]}
      >
        <p>Note</p>
      </HeroCard>,
      { locale: 'en' },
    );
    const card = screen.getByRole('region', { name: 'Block' });
    const values = [...card.querySelectorAll('dd')];
    expect(values.map((value) => value.textContent)).toEqual([
      '$ 1,000.50',
      'US$ 20',
      '$ 3',
      '$ 4',
      'US$ 5',
    ]);
    expect(values[0]?.className).toContain('text-display');
    expect(values[1]?.className).toContain('text-heading');
    expect(card.textContent).toContain('October');
    expect(card.textContent).toContain('Note');
  });
});
