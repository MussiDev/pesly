import { GROUP_RULE_START } from '@pesly/shared';
import { describe, expect, it } from 'vitest';
import {
  groupPaymentLines,
  type GroupLine,
  type GroupLineKind,
  type LedgerEntry,
  type OpeningBalance,
} from '../../src/reports/domain/group-lines';
import { followsGroupRule, paidForOthersAt } from '../../src/reports/domain/group-rule';

const DAY_MS = 24 * 60 * 60 * 1000;
const START = new Date('2027-01-01T03:00:00Z');
const dayAt = (index: number) => new Date(START.getTime() + index * DAY_MS);

const owes = (balance: bigint): OpeningBalance[] => [{ memberId: 'ana', currency: 'ARS', balance }];

function expense(day: number, owedToMember: bigint, owedByMember: bigint): LedgerEntry {
  return {
    kind: 'expense',
    memberId: 'ana',
    at: dayAt(day),
    currency: 'ARS',
    owedToMember,
    owedByMember,
  };
}

/** Cash from the other person; negative when Ana pays. */
function payment(day: number, cash: bigint): LedgerEntry {
  const amount = cash < 0n ? -cash : cash;
  return {
    kind: 'payment',
    id: `payment-${String(day)}`,
    memberId: 'ana',
    at: dayAt(day),
    received: cash > 0n,
    currency: 'ARS',
    cash: amount,
    rate: null,
    legs: [{ currency: 'ARS', amount }],
    accountId: 'bank',
  };
}

const total = (lines: readonly GroupLine[], ...kinds: GroupLineKind[]): bigint =>
  lines.filter(({ kind }) => kinds.includes(kind)).reduce((sum, { amount }) => sum + amount, 0n);

const summary = (lines: readonly GroupLine[]) =>
  lines.map(({ kind, at, amount }) => [kind, (at.getTime() - START.getTime()) / DAY_MS, amount]);

describe('followsGroupRule', () => {
  const before = '2026-12-31';

  it('looks at the day a card purchase was sent, and at the date of any other expense', () => {
    const card = { occurredOn: before, paidWithCard: true };
    expect(followsGroupRule({ ...card, sentOn: GROUP_RULE_START })).toBe(true);
    expect(followsGroupRule({ ...card, sentOn: before })).toBe(false);

    const cash = { sentOn: GROUP_RULE_START, paidWithCard: false };
    expect(followsGroupRule({ ...cash, occurredOn: before })).toBe(false);
    expect(followsGroupRule({ ...cash, occurredOn: GROUP_RULE_START })).toBe(true);
  });

  it('dates what was paid before the start on the day it was sent, and the rest when it was paid', () => {
    expect(paidForOthersAt(dayAt(-20), dayAt(4), START)).toEqual(dayAt(4));
    expect(paidForOthersAt(dayAt(9), dayAt(4), START)).toEqual(dayAt(9));
    expect(paidForOthersAt(START, dayAt(4), START)).toEqual(START);
  });
});

describe('groupPaymentLines', () => {
  it('answers nothing without payments', () => {
    expect(groupPaymentLines(owes(500n), [expense(1, 100n, 0n)])).toEqual([]);
  });

  it('covers the old debt first, whatever the order of the entries', () => {
    const entries = [payment(9, 2_500n), expense(3, 1_500n, 0n)];
    expect(summary(groupPaymentLines(owes(2_000n), entries))).toEqual([
      ['received', 9, 500n],
      ['returned', 9, 2_000n],
    ]);
  });

  it('keeps the account and the payment on the money, and no account on what was compensated', () => {
    const lines = groupPaymentLines([], [expense(1, 2_500n, 800n), payment(2, 1_700n)]);
    expect(lines).toMatchObject([
      { kind: 'received', amount: 1_700n, accountId: 'bank', paymentId: 'payment-2' },
      { kind: 'compensated', amount: 800n, accountId: null, paymentId: 'payment-2' },
    ]);
  });

  it('compensates two equal debts on the day they cancel out, without a payment', () => {
    const lines = groupPaymentLines([], [expense(1, 900n, 0n), expense(5, 0n, 900n)]);
    expect(summary(lines)).toEqual([['compensated', 5, 900n]]);
  });

  it('does not count old debt as compensated: it never went out as money', () => {
    const lines = groupPaymentLines(owes(900n), [expense(5, 0n, 900n)]);
    expect(lines).toEqual([]);
  });

  it('keeps the two currencies apart', () => {
    const dollars: LedgerEntry = {
      ...expense(1, 700n, 0n),
      currency: 'USD',
    };
    const lines = groupPaymentLines(owes(1_000n), [dollars, payment(2, 1_000n)]);
    expect(summary(lines)).toEqual([['returned', 2, 1_000n]]);
  });

  it('takes a payment in two currencies only with its rate (sad path)', () => {
    const joined = {
      ...payment(2, 1_000n),
      legs: [{ currency: 'USD', amount: 5n }],
    } as LedgerEntry;
    expect(() => groupPaymentLines([], [joined])).toThrow(RangeError);
  });

  it('once nothing is owed, what came back or was compensated is exactly what was paid for others', () => {
    // A fixed linear congruential generator: the same 400 histories on every run.
    let seed = 20_270_101;
    const upTo = (max: number): number => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % max;
    };
    for (let history = 0; history < 400; history += 1) {
      const opening = BigInt(upTo(40_000) - 20_000);
      let balance = opening;
      let paidForOthers = 0n;
      const entries: LedgerEntry[] = [];
      const size = 1 + upTo(12);
      for (let index = 0; index < size; index += 1) {
        const amount = BigInt(1 + upTo(30_000));
        const kind = upTo(3);
        if (kind === 0) {
          entries.push(expense(index, amount, 0n));
          paidForOthers += amount;
          balance += amount;
        } else if (kind === 1) {
          entries.push(expense(index, 0n, amount));
          balance -= amount;
        } else {
          // Either way, and also for more than what is owed.
          const cash = upTo(2) === 0 ? amount : -amount;
          entries.push(payment(index, cash));
          balance -= cash;
        }
      }
      if (balance !== 0n) entries.push(payment(size, balance));

      const lines = groupPaymentLines(owes(opening), entries);
      expect(total(lines, 'received', 'compensated'), `history ${String(history)}`).toBe(
        paidForOthers,
      );
    }
  });
});
