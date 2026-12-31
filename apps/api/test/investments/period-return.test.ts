import { addDays } from '@pesly/shared';
import { describe, expect, it } from 'vitest';
import { periodReturn, type HoldingSnapshot } from '../../src/investments/domain/period-return';

const UNIT = 100_000_000n;
const FROM = '2026-10-01';
const TO = '2026-10-31';
const nextDay = (day: string) => addDays(day, 1);
const ALL_DAYS = Array.from({ length: 31 }, (_, index) => addDays(FROM, index));

type Day = { quantity?: bigint; price: bigint | null; pricedDaysAgo?: number } | null;

/** The snapshots of one holding: `at` says what it was on each day, null when it did not exist. */
function holding(id: string, at: (day: string) => Day, days: readonly string[] = ALL_DAYS) {
  return days.flatMap((date): HoldingSnapshot[] => {
    const state = at(date);
    if (state === null) return [];
    const takenAt = new Date(`${date}T23:59:00.000Z`);
    return [
      {
        holdingId: id,
        date,
        currency: 'ARS',
        quantity: state.quantity ?? 10n * UNIT,
        unitPrice: state.price,
        pricedAt:
          state.price === null
            ? null
            : new Date(takenAt.getTime() - (state.pricedDaysAgo ?? 0) * 86_400_000),
        takenAt,
      },
    ];
  });
}

const run = (rows: HoldingSnapshot[], days: readonly string[] = ALL_DAYS) =>
  periodReturn(rows, days, { from: FROM, to: TO, nextDay });

describe('periodReturn', () => {
  it('with 30 days of prices and no movement, everything is price change', () => {
    const rows = holding('a', (day) => ({ price: day < '2026-10-15' ? 100_00n : 125_00n }));

    expect(run(rows)).toEqual({
      available: true,
      basisPoints: 2_500n,
      startValue: 1_000_00n,
      endValue: 1_250_00n,
      priceChange: 250_00n,
      contributions: 0n,
      withdrawals: 0n,
    });
  });

  it('shows a loss as a negative return', () => {
    const rows = holding('a', (day) => ({ price: day === TO ? 80_00n : 100_00n }));
    expect(run(rows)).toMatchObject({ basisPoints: -2_000n, priceChange: -200_00n });
  });

  it('a contribution inside the window is not a gain', () => {
    // Twice the units on the 10th at an unchanged price: more money, no return.
    const rows = holding('a', (day) => ({
      price: 100_00n,
      quantity: day < '2026-10-10' ? 10n * UNIT : 20n * UNIT,
    }));

    expect(run(rows)).toEqual({
      available: true,
      basisPoints: 0n,
      startValue: 1_000_00n,
      endValue: 2_000_00n,
      priceChange: 0n,
      contributions: 1_000_00n,
      withdrawals: 0n,
    });
  });

  it('weights by time: buying after the rise does not dilute the percentage', () => {
    // +50% on the 5th with 10 units, then 90 more units bought on the 20th.
    const rows = holding('a', (day) => ({
      price: day < '2026-10-05' ? 100_00n : 150_00n,
      quantity: day < '2026-10-20' ? 10n * UNIT : 100n * UNIT,
    }));

    expect(run(rows)).toMatchObject({
      basisPoints: 5_000n,
      priceChange: 500_00n,
      contributions: 13_500_00n,
      endValue: 15_000_00n,
    });
  });

  it('separates a partial sale and a holding that was removed as withdrawals', () => {
    const rows = [
      ...holding('a', (day) => ({
        price: 100_00n,
        quantity: day < '2026-10-10' ? 10n * UNIT : 4n * UNIT,
      })),
      ...holding('b', (day) => (day < '2026-10-12' ? { price: 50_00n } : null)),
    ];

    expect(run(rows)).toMatchObject({
      basisPoints: 0n,
      startValue: 1_500_00n,
      endValue: 400_00n,
      priceChange: 0n,
      contributions: 0n,
      withdrawals: 1_100_00n,
    });
  });

  it('a holding added inside the window enters at its first price, even if priced days later', () => {
    const rows = [
      ...holding('a', () => ({ price: 100_00n })),
      ...holding('b', (day) =>
        day < '2026-10-08'
          ? null
          : { price: day < '2026-10-10' ? null : day === TO ? 60_00n : 50_00n },
      ),
    ];

    expect(run(rows)).toMatchObject({
      available: true,
      contributions: 500_00n,
      priceChange: 100_00n,
      // 100 over the 1.500 invested when it happened.
      basisPoints: 667n,
    });
  });

  it('the parts always add up to the difference, whatever the rounding', () => {
    const rows = holding('a', (day) => ({
      price: BigInt(100 + Number(day.slice(-2)) * 7),
      quantity: 33_333_333n + BigInt(day.slice(-2)) * 1_234_567n,
    }));
    const result = run(rows);
    if (!result.available) throw new Error('expected a figure');
    expect(result.endValue - result.startValue).toBe(
      result.priceChange + result.contributions - result.withdrawals,
    );
  });

  it('does not count when the history starts one day short of the window', () => {
    const days = ALL_DAYS.slice(1);
    const rows = holding('a', () => ({ price: 100_00n }), days);
    expect(run(rows, days)).toEqual({ available: false, reason: 'insufficient_history' });
  });

  it('is unavailable with no rows at all', () => {
    expect(run([], [])).toEqual({ available: false, reason: 'insufficient_history' });
  });

  it('is unavailable when the last day was not stored', () => {
    const days = ALL_DAYS.slice(0, -1);
    const rows = holding('a', () => ({ price: 100_00n }), days);
    expect(run(rows, days)).toEqual({ available: false, reason: 'incomplete_history' });
  });

  it('a missing day is harmless while quantities do not change', () => {
    const days = ALL_DAYS.filter((day) => day !== '2026-10-10');
    const rows = holding('a', (day) => ({ price: day === TO ? 110_00n : 100_00n }), days);
    expect(run(rows, days)).toMatchObject({ available: true, basisPoints: 1_000n });
  });

  it('a missing day on which quantities changed makes the split unknown', () => {
    const days = ALL_DAYS.filter((day) => day !== '2026-10-10');
    const rows = holding(
      'a',
      (day) => ({ price: 100_00n, quantity: day < '2026-10-10' ? UNIT : 2n * UNIT }),
      days,
    );
    expect(run(rows, days)).toEqual({ available: false, reason: 'incomplete_history' });
  });

  it.each([
    ['the first day', (day: string) => day === FROM],
    ['a day in the middle', (day: string) => day === '2026-10-15'],
    ['every day', () => true],
  ])('is unavailable when a price is missing on %s', (_name, missing) => {
    const rows = [
      ...holding('a', () => ({ price: 100_00n })),
      ...holding('b', (day) => ({ price: missing(day) ? null : 50_00n })),
    ];
    expect(run(rows)).toEqual({ available: false, reason: 'missing_price' });
  });

  it('a price nobody updated is not shown as a 0% return', () => {
    const rows = holding('a', (day) => ({
      price: 100_00n,
      pricedDaysAgo: Number(day.slice(-2)) - 1,
    }));
    expect(run(rows)).toEqual({ available: false, reason: 'stale_price' });
  });

  it('an old price in the middle only matters on a day quantities change', () => {
    const at = (moves: boolean) =>
      holding('a', (day) => ({
        price: 100_00n,
        pricedDaysAgo: day === '2026-10-15' ? 8 : 0,
        quantity: moves && day >= '2026-10-15' ? 2n * UNIT : UNIT,
      }));
    expect(run(at(false))).toMatchObject({ available: true });
    expect(run(at(true))).toEqual({ available: false, reason: 'stale_price' });
  });

  it('a currency sold in full and bought again does not divide by zero', () => {
    const rows = holding('a', (day) =>
      day > '2026-10-10' && day < '2026-10-20' ? null : { price: 100_00n },
    );
    expect(run(rows)).toMatchObject({
      available: true,
      basisPoints: 0n,
      contributions: 1_000_00n,
      withdrawals: 1_000_00n,
    });
  });
});
