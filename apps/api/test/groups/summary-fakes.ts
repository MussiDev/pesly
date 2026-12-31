import type { AccountCurrency } from '@pesly/shared';
import type {
  ExpenseSummaryRange,
  ExpenseSummaryRow,
  GroupExpenseSummaryReader,
  PayerSummaryRow,
} from '../../src/groups/application/ports/group-expense-summary-reader';

/** Returns the rows the test sets, in the order given, and records every call. */
export class FakeSummaryReader implements GroupExpenseSummaryReader {
  rows: ExpenseSummaryRow[] = [];
  readonly calls: { groupId: string; range: ExpenseSummaryRange; ownMemberId: string }[] = [];

  async summarize(
    groupId: string,
    range: ExpenseSummaryRange,
    ownMemberId: string,
  ): Promise<ExpenseSummaryRow[]> {
    await Promise.resolve();
    this.calls.push({ groupId, range, ownMemberId });
    return [...this.rows];
  }

  payerRows: PayerSummaryRow[] = [];

  async summarizePayers(): Promise<PayerSummaryRow[]> {
    await Promise.resolve();
    return [...this.payerRows];
  }
}

export function summaryRow(
  currency: AccountCurrency,
  categoryId: string,
  total: bigint,
  count = 1,
  ownShare = 0n,
): ExpenseSummaryRow {
  return { currency, categoryId, total, count, ownShare };
}

export function payerRow(
  currency: AccountCurrency,
  memberId: string,
  total: bigint,
  count = 1,
): PayerSummaryRow {
  return { currency, memberId, total, count };
}
