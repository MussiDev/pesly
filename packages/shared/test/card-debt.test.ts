import { describe, expect, it } from 'vitest';
import { cardDebt, nextStatementDue, type StatementResponse } from '../src';

describe('cardDebt', () => {
  it('adds every installment to what the card account owes', () => {
    // A single purchase of 45.678 and 1.800.000 in installments, nothing paid.
    expect(cardDebt(180000000n, -4567800n)).toBe(184567800n);
  });

  it('nets the payments, so a paid installment is not counted twice', () => {
    // The first installment (150.000) was paid: the account is in credit by that much.
    expect(cardDebt(180000000n, 15000000n)).toBe(165000000n);
  });

  it('is negative when the card holds a credit', () => {
    expect(cardDebt(0n, 500n)).toBe(-500n);
  });
});

function statement(overrides: Partial<StatementResponse>): StatementResponse {
  return {
    id: 's',
    cardId: 'c',
    period: '2027-01',
    closingDate: '2027-01-24',
    dueDate: '2027-02-05',
    status: 'open',
    totals: { ARS: '0', USD: '0' },
    installments: [],
    payments: null,
    ...overrides,
  };
}

const closed = (period: string, total: string, paid: string) =>
  statement({
    period,
    dueDate: `${period}-28`,
    status: 'closed',
    totals: { ARS: total, USD: '0' },
    payments: { ARS: { paid, status: 'partially_paid' }, USD: { paid: '0', status: 'paid' } },
  });

describe('nextStatementDue', () => {
  const open = statement({ totals: { ARS: '900', USD: '0' } });

  it('is what is left of the oldest closed statement that is not paid', () => {
    // Newest first, as the API lists them.
    const next = nextStatementDue([
      open,
      closed('2026-12', '700', '0'),
      closed('2026-11', '500', '200'),
    ]);

    expect(next).toEqual({ period: '2026-11', dueDate: '2026-11-28', ARS: 300n, USD: 0n });
  });

  it('is the open statement when the closed ones are paid', () => {
    const next = nextStatementDue([open, closed('2026-12', '700', '700')]);

    expect(next).toEqual({ period: '2027-01', dueDate: '2027-02-05', ARS: 900n, USD: 0n });
  });

  it('is nothing when no statement has anything to pay', () => {
    expect(nextStatementDue([statement({})])).toBeNull();
    expect(nextStatementDue([])).toBeNull();
  });
});
