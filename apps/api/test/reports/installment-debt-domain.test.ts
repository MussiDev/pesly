import { describe, expect, it } from 'vitest';
import {
  installmentDebt,
  type InstallmentDebtRow,
} from '../../src/reports/domain/installment-debt';

const POINTS = [
  { date: '2026-05-31', month: '2026-05' },
  { date: '2026-06-30', month: '2026-06' },
  { date: '2026-07-31', month: '2026-07' },
];

function row(overrides: Partial<InstallmentDebtRow>): InstallmentDebtRow {
  return { purchaseMonth: '2026-04', currency: 'ARS', sum: 1000000n, ...overrides };
}

describe('installmentDebt', () => {
  it('(AC-35, AC-36) counts every installment bought by the point, closed statement or not', () => {
    // The payments are in the card account balance, so a closed statement must still count here.
    const rows = [row({}), row({ sum: 5n }), row({ purchaseMonth: '2026-06' })];
    const debt = installmentDebt(rows, POINTS);

    expect(debt.get('2026-05-31')).toEqual({ ARS: 1000005n, USD: 0n });
    expect(debt.get('2026-07-31')).toEqual({ ARS: 2000005n, USD: 0n });
  });

  it('leaves out a purchase made after the point month', () => {
    const rows = [row({ purchaseMonth: '2026-07' })];
    const debt = installmentDebt(rows, POINTS);

    expect(debt.get('2026-05-31')).toEqual({ ARS: 0n, USD: 0n });
    expect(debt.get('2026-06-30')).toEqual({ ARS: 0n, USD: 0n });
    expect(debt.get('2026-07-31')).toEqual({ ARS: 1000000n, USD: 0n });
  });

  it('keeps the currencies apart', () => {
    const rows = [row({ currency: 'USD', sum: 7n })];
    expect(installmentDebt(rows, POINTS).get('2026-06-30')).toEqual({ ARS: 0n, USD: 7n });
  });

  it('returns an entry per point even with no rows', () => {
    const debt = installmentDebt([], POINTS);
    expect([...debt.keys()]).toEqual(['2026-05-31', '2026-06-30', '2026-07-31']);
  });

  it('is invalid for an unknown currency', () => {
    expect(() => installmentDebt([row({ currency: 'EUR' })], POINTS)).toThrow(/currency/i);
  });
});
