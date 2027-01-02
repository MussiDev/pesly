import { convertMinorUnits } from '@pesly/shared';
import type { FlowCurrency } from './conversion';

/**
 * What a group adds to the reports of one member besides "spent":
 * - `paid_for_others`: the others' part of what the member paid;
 * - `received`: what they got back from it, as income;
 * - `returned`: what they got back of a debt that never counted as money going out, so it is not
 *   income;
 * - `compensated`: what was cancelled against the member's own debt without any cash.
 * Net is income plus `received` plus `compensated`, minus spent, minus `paid_for_others`.
 */
export type GroupLineKind = 'paid_for_others' | 'received' | 'returned' | 'compensated';

export interface GroupLine {
  kind: GroupLineKind;
  at: Date;
  currency: FlowCurrency;
  /** ARS per USD scaled by 10,000; null when none was stored. */
  rate: bigint | null;
  amount: bigint;
  /** The member's account the money entered; null on every other line and when it is not known. */
  accountId: string | null;
  /** The payment behind it; null on `paid_for_others` and on debts that cancelled by themselves. */
  paymentId: string | null;
}

/** An expense of a group, as it changes what one member is owed or owes. */
export interface LedgerExpense {
  kind: 'expense';
  /** The member row; a person who left and came back has two. */
  memberId: string;
  at: Date;
  currency: FlowCurrency;
  /** The others' part when the member paid, otherwise 0. */
  owedToMember: bigint;
  /** The member's part when somebody else paid, otherwise 0. */
  owedByMember: bigint;
}

/** A payment the member received or made. */
export interface LedgerPayment {
  kind: 'payment';
  id: string;
  memberId: string;
  at: Date;
  received: boolean;
  /** The cash that moved, in its own currency. */
  currency: FlowCurrency;
  cash: bigint;
  /** Only a payment that joins both currencies has one. */
  rate: bigint | null;
  /** The debts it clears; positive goes from who pays to who receives. */
  legs: readonly { currency: FlowCurrency; amount: bigint }[];
  accountId: string | null;
}

export type LedgerEntry = LedgerExpense | LedgerPayment;

export interface OpeningBalance {
  memberId: string;
  currency: FlowCurrency;
  /** Positive when the group owed the member when the rule started. */
  balance: bigint;
}

/** What is open between a member and their group in one currency. Every amount is 0 or more. */
interface Position {
  /** Owed to the member and never counted as money going out: the old debt. It is covered first. */
  uncounted: bigint;
  /** Owed to the member and counted as paid for others. */
  counted: bigint;
  /** Owed by the member. */
  owed: bigint;
  /** The part of `owed` that came in as cash and was already counted as income. */
  advance: bigint;
}

const min = (a: bigint, b: bigint): bigint => (a < b ? a : b);

/** Takes `amount` off what the member is owed, the oldest debt first. */
function collect(position: Position, amount: bigint) {
  const uncounted = min(position.uncounted, amount);
  const counted = min(position.counted, amount - uncounted);
  position.uncounted -= uncounted;
  position.counted -= counted;
  return { uncounted, excess: amount - uncounted - counted };
}

/** Takes `amount` off what the member owes. */
function repay(position: Position, amount: bigint) {
  const paid = min(position.owed, amount);
  const advance = min(position.advance, paid);
  position.owed -= paid;
  position.advance -= advance;
  return { advance, excess: amount - paid };
}

/** Cancels what the member is owed against what they owe; answers what counts as compensated. */
function cancelOut(position: Position): bigint {
  const both = min(position.uncounted + position.counted, position.owed);
  const { uncounted } = collect(position, both);
  const { advance } = repay(position, both);
  return both - uncounted - advance;
}

/** What a payment leaves on the lines of the member, in the currency of its cash. */
function applyPayment(
  payment: LedgerPayment,
  positionOf: (currency: FlowCurrency) => Position,
): { income: bigint; returned: bigint; compensated: bigint } {
  const value = (amount: bigint, currency: FlowCurrency): bigint => {
    if (currency === payment.currency) return amount;
    if (payment.rate === null) throw new RangeError('A payment in two currencies needs a rate');
    return convertMinorUnits(amount, currency, payment.rate);
  };
  let recovered = 0n;
  let old = 0n;
  let notCompensated = 0n;
  for (const leg of payment.legs) {
    const position = positionOf(leg.currency);
    const toMember = leg.amount > 0n === payment.received;
    const amount = leg.amount < 0n ? -leg.amount : leg.amount;
    if (toMember) {
      const { uncounted, excess } = collect(position, amount);
      position.owed += excess;
      if (payment.received) position.advance += excess;
      old += value(uncounted, leg.currency);
      recovered += value(amount - (payment.received ? 0n : excess), leg.currency);
    } else {
      const { advance, excess } = repay(position, amount);
      // More than they owed: the group owes it back, and it never counted as money going out.
      position.uncounted += excess;
      notCompensated += value(advance + (payment.received ? excess : 0n), leg.currency);
    }
  }
  const cash = payment.received ? payment.cash : 0n;
  const returned = min(cash, old);
  const income = cash - returned;
  return { income, returned, compensated: recovered - old - income - notCompensated };
}

/** Expenses go before payments of the same instant, so a payment always finds its debt. */
function inOrder(a: LedgerEntry, b: LedgerEntry): number {
  const time = a.at.getTime() - b.at.getTime();
  if (time !== 0) return time;
  return a.kind === b.kind ? 0 : a.kind === 'expense' ? -1 : 1;
}

/**
 * Follows each group of the member from the start of the rule and answers the money that came back
 * and what was compensated. A payment covers the old debt first, and then what the member paid for
 * others. Both debts are cancelled against each other when there is a payment, or when they are
 * equal and nothing is left to pay.
 */
export function groupPaymentLines(
  openings: readonly OpeningBalance[],
  entries: readonly LedgerEntry[],
): GroupLine[] {
  const positions = new Map<string, Position>();
  const positionOf = (memberId: string, currency: FlowCurrency): Position => {
    const key = `${memberId}|${currency}`;
    const known = positions.get(key);
    if (known) return known;
    const created: Position = { uncounted: 0n, counted: 0n, owed: 0n, advance: 0n };
    positions.set(key, created);
    return created;
  };
  for (const { memberId, currency, balance } of openings) {
    const position = positionOf(memberId, currency);
    if (balance > 0n) position.uncounted += balance;
    else position.owed -= balance;
  }

  const lines: GroupLine[] = [];
  const add = (
    line: Pick<GroupLine, 'kind' | 'at' | 'currency' | 'rate' | 'amount'> & Partial<GroupLine>,
  ) => {
    if (line.amount !== 0n) lines.push({ accountId: null, paymentId: null, ...line });
  };
  for (const entry of [...entries].sort(inOrder)) {
    const { at, currency, memberId } = entry;
    if (entry.kind === 'expense') {
      const position = positionOf(memberId, currency);
      position.counted += entry.owedToMember;
      position.owed += entry.owedByMember;
      if (position.owed === position.uncounted + position.counted) {
        add({ kind: 'compensated', at, currency, rate: null, amount: cancelOut(position) });
      }
      continue;
    }
    const { rate, accountId, id: paymentId } = entry;
    const { income, returned, compensated } = applyPayment(entry, (legCurrency) =>
      positionOf(memberId, legCurrency),
    );
    add({ kind: 'received', at, currency, rate, amount: income, accountId, paymentId });
    add({ kind: 'returned', at, currency, rate, amount: returned, accountId, paymentId });
    add({ kind: 'compensated', at, currency, rate, amount: compensated, paymentId });
    for (const { currency: legCurrency } of entry.legs) {
      const amount = cancelOut(positionOf(memberId, legCurrency));
      add({ kind: 'compensated', at, currency: legCurrency, rate, amount, paymentId });
    }
  }
  return lines;
}
