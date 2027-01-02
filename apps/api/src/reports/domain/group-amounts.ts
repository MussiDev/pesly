import { dateInTimeZone } from '@pesly/shared';
import type { FlowCurrency } from './conversion';
import { convertRows } from './flows';
import type { GroupLine, GroupLineKind } from './group-lines';

/** The group lines of one period added up, in one currency. */
export interface GroupAmounts {
  paidForOthers: bigint;
  received: bigint;
  returned: bigint;
  compensated: bigint;
  /** The part of `received` and `returned` that names no account of the member. */
  withoutAccount: bigint;
}

const FIELDS: Record<GroupLineKind, Exclude<keyof GroupAmounts, 'withoutAccount'>> = {
  paid_for_others: 'paidForOthers',
  received: 'received',
  returned: 'returned',
  compensated: 'compensated',
};

export const noGroupAmounts = (): GroupAmounts => ({
  paidForOthers: 0n,
  received: 0n,
  returned: 0n,
  compensated: 0n,
  withoutAccount: 0n,
});

export function addGroupLine(
  amounts: GroupAmounts,
  { kind, hasAccount }: { kind: GroupLineKind; hasAccount: boolean },
  amount: bigint,
): void {
  amounts[FIELDS[kind]] += amount;
  if (!hasAccount && (kind === 'received' || kind === 'returned')) amounts.withoutAccount += amount;
}

export interface GroupAmountsWindow {
  from: Date;
  before: Date;
  /** Keeps only the money that entered this account. */
  accountId?: string | undefined;
}

export function groupLinesIn(
  lines: readonly GroupLine[],
  { from, before, accountId }: GroupAmountsWindow,
): GroupLine[] {
  return lines.filter(
    (line) =>
      line.at >= from &&
      line.at < before &&
      (accountId === undefined || line.accountId === accountId),
  );
}

/**
 * The lines of the window by local month, in the display currency. Only the months with a line have
 * an entry. A line in the other currency without a stored rate is left out and counted.
 */
export function groupAmountsByMonth(
  lines: readonly GroupLine[],
  window: GroupAmountsWindow & { timeZone: string },
  display: FlowCurrency,
): { byMonth: Map<string, GroupAmounts>; unconvertedCount: number } {
  const rows = new Map<
    string,
    {
      month: string;
      kind: GroupLineKind;
      hasAccount: boolean;
      currency: FlowCurrency;
      rate: bigint | null;
      sum: bigint;
      count: number;
    }
  >();
  for (const { kind, at, currency, rate, amount, accountId } of groupLinesIn(lines, window)) {
    const month = dateInTimeZone(at, window.timeZone).slice(0, 7);
    // Added up before converting, like every other row of the reports, so the rounding is the same.
    const hasAccount = accountId !== null;
    const key = `${month}|${kind}|${String(hasAccount)}|${currency}|${String(rate)}`;
    const row = rows.get(key);
    if (row) {
      row.sum += amount;
      row.count += 1;
    } else rows.set(key, { month, kind, hasAccount, currency, rate, sum: amount, count: 1 });
  }
  const { items, unconvertedCount } = convertRows([...rows.values()], display, 'count');
  const byMonth = new Map<string, GroupAmounts>();
  for (const { row, amount } of items) {
    const amounts = byMonth.get(row.month) ?? noGroupAmounts();
    byMonth.set(row.month, amounts);
    addGroupLine(amounts, row, amount);
  }
  return { byMonth, unconvertedCount };
}
