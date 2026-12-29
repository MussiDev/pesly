// @vitest-environment happy-dom
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MonthBars } from '../src/features/reports/income-expenses/month-bars';
import { renderApp } from './support/render-app';

afterEach(cleanup);

/** The chart for one month earning `income` minor units. */
function axis(income: bigint, locale: 'es' | 'en' = 'es') {
  cleanup();
  renderApp(
    <MonthBars
      months={[{ month: '2026-10', income, expenses: 0n, net: income }]}
      currency="ARS"
      locale={locale}
    />,
    { locale },
  );
  return {
    unit: document.querySelector('[data-slot="chart-unit"]')?.textContent ?? null,
    ticks: [...document.querySelectorAll('[data-tick]')].map((tick) => tick.textContent),
  };
}

describe('income and expenses axis (M7)', () => {
  it.each([
    // Minor units: the major amount is a hundredth of each.
    [90_000n, null, ['1.000', '500', '0']],
    [100n, null, ['1', '0,5', '0']],
    [150_000n, 'En miles', ['2', '1', '0']],
    [123_456_789_00n, 'En millones', ['200', '100', '0']],
    [1_900_000_000_00n, 'En miles de millones', ['2', '1', '0']],
    [400_000_000_000_000_00n, 'En billones', ['500', '250', '0']],
    [9_223_372_036_854_775_807n, 'En mil billones', ['100', '50', '0']],
  ])('%s minor units: one unit above, short labels on the axis', (income, unit, ticks) => {
    expect(axis(income)).toEqual({ unit, ticks });
  });

  it('keeps every label within five characters, whatever the scale', () => {
    for (let income = 1n; income < 9_000_000_000_000_000_000n; income *= 7n) {
      for (const tick of axis(income).ticks) expect(tick.length).toBeLessThanOrEqual(5);
    }
  });

  it('names the unit in English', () => {
    expect(axis(123_456_789_00n, 'en').unit).toBe('In millions');
  });
});
