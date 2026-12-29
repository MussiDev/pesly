import { describe, expect, it } from 'vitest';
import type { DueStatement } from '../../src/dashboard/domain/agenda';
import { pendingCardOf } from '../../src/dashboard/domain/pending-card';

const statement = (fields: Partial<DueStatement>): DueStatement => ({
  cardId: 'card-1',
  cardName: 'Visa',
  statementId: 's-1',
  period: '2026-10',
  dueDate: '2026-11-05',
  closed: true,
  owed: { ARS: 100n, USD: 0n },
  ...fields,
});

describe('pendingCardOf', () => {
  it('includes both ends of the range and no other day', () => {
    const pending = pendingCardOf(
      [
        statement({ dueDate: '2026-11-01' }),
        statement({ dueDate: '2026-11-30' }),
        statement({ dueDate: '2026-12-01' }),
        statement({ dueDate: '2026-10-31' }),
      ],
      '2026-11-01',
      '2026-11-30',
    );

    expect(pending).toEqual({ amounts: { ars: 200n, usd: 0n }, nextDueDate: '2026-11-01' });
  });

  it('does not let a credit in one currency pay for the other', () => {
    const pending = pendingCardOf(
      [statement({ owed: { ARS: -50n, USD: 30n } })],
      '2026-11-01',
      '2026-11-30',
    );

    expect(pending.amounts).toEqual({ ars: 0n, usd: 30n });
  });

  it('is zero with no date for no statements', () => {
    expect(pendingCardOf([], '2026-11-01', '2026-11-30')).toEqual({
      amounts: { ars: 0n, usd: 0n },
      nextDueDate: null,
    });
  });
});
