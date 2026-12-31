import { addDays, type ValuationCurrency } from '@pesly/shared';
import { describe, expect, it } from 'vitest';
import {
  GetInvestmentsReturn,
  type HoldingHistoryReader,
} from '../../src/investments/application/get-investments-return';
import type { HoldingSnapshot } from '../../src/investments/domain/period-return';
import { scopeFor } from './fakes/in-memory-investments';

const NOW = new Date('2026-11-01T02:00:00.000Z');
const USER_ID = '3f1c9a52-8a0e-4c7e-9f0d-5b6f1b0c2a11';

function rows(currency: ValuationCurrency, from: string, to: string, lastPrice: bigint) {
  const result: HoldingSnapshot[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const takenAt = new Date(`${date}T23:00:00.000Z`);
    result.push({
      holdingId: `holding-${currency}`,
      date,
      currency,
      quantity: 100_000_000n,
      unitPrice: date === to ? lastPrice : 100_00n,
      pricedAt: takenAt,
      takenAt,
    });
  }
  return result;
}

async function execute(
  stored: HoldingSnapshot[],
  held: ValuationCurrency[] = ['USD', 'ARS'],
  timeZone = 'UTC',
) {
  const history: HoldingHistoryReader = {
    timeZoneOf: () => Promise.resolve(timeZone),
    currenciesHeld: () => Promise.resolve(held),
    snapshotsSince: (_scope, date) => Promise.resolve(stored.filter((row) => row.date >= date)),
  };
  return new GetInvestmentsReturn(history, { now: () => NOW }).execute(
    await scopeFor(USER_ID, 'read'),
  );
}

describe('GetInvestmentsReturn', () => {
  it('gives pesos and dollars their own return, never converted nor added', async () => {
    const result = await execute([
      ...rows('ARS', '2026-09-20', '2026-10-31', 130_00n),
      ...rows('USD', '2026-09-20', '2026-10-31', 95_00n),
    ]);

    expect(result.period).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(result.currencies).toMatchObject([
      { currency: 'ARS', recordedDays: 30, result: { basisPoints: 3_000n, priceChange: 30_00n } },
      { currency: 'USD', recordedDays: 30, result: { basisPoints: -500n, priceChange: -5_00n } },
    ]);
  });

  it('counts the days of the currency that has less history', async () => {
    const result = await execute([
      ...rows('ARS', '2026-09-20', '2026-10-31', 130_00n),
      ...rows('USD', '2026-10-21', '2026-10-31', 95_00n),
    ]);

    expect(result.currencies[0]?.result.available).toBe(true);
    expect(result.currencies[1]).toEqual({
      currency: 'USD',
      recordedDays: 10,
      result: { available: false, reason: 'insufficient_history' },
    });
  });

  it('leaves out a currency the user no longer holds', async () => {
    const result = await execute(rows('USD', '2026-09-20', '2026-10-31', 95_00n), ['ARS']);
    expect(result.currencies).toEqual([
      {
        currency: 'ARS',
        recordedDays: 0,
        result: { available: false, reason: 'insufficient_history' },
      },
    ]);
  });

  it('has nothing to compare before the first daily snapshot', async () => {
    expect(await execute([], ['ARS'])).toEqual({
      period: null,
      currencies: [
        {
          currency: 'ARS',
          recordedDays: 0,
          result: { available: false, reason: 'insufficient_history' },
        },
      ],
    });
    expect(await execute([], [])).toEqual({ period: null, currencies: [] });
  });

  it('does not present an old period as the last 30 days when the job stopped', async () => {
    const result = await execute(rows('ARS', '2026-09-20', '2026-10-29', 130_00n), ['ARS']);
    expect(result).toMatchObject({
      period: null,
      currencies: [{ result: { available: false, reason: 'incomplete_history' } }],
    });
  });

  it('dates the window in the time zone of the user', async () => {
    // 02:00 UTC on the 1st is still the 31st in Buenos Aires: the 29th is two days old there.
    const result = await execute(
      rows('ARS', '2026-09-20', '2026-10-29', 130_00n),
      ['ARS'],
      'America/Argentina/Buenos_Aires',
    );
    expect(result.period).toEqual({ from: '2026-09-29', to: '2026-10-29' });
    expect(result.currencies[0]?.result.available).toBe(true);
  });
});
