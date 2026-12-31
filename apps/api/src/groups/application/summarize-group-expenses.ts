import type { AccountCurrency, GroupExpenseSummaryQuery } from '@pesly/shared';
import type { GroupCategory } from '../domain/group-category';
import { GroupAccess } from './group-access';
import type {
  ExpenseSummaryRow,
  GroupExpenseSummaryReader,
  PayerSummaryRow,
} from './ports/group-expense-summary-reader';
import type { GroupRepository } from './ports/group-repository';

export interface GroupExpenseSummaryLine {
  categoryId: string;
  total: bigint;
  count: number;
  /** The caller's own part. */
  ownShare: bigint;
}

export interface GroupExpenseSummaryPayer {
  memberId: string;
  total: bigint;
  count: number;
}

export interface GroupExpenseSummaryCurrency {
  currency: AccountCurrency;
  total: bigint;
  count: number;
  /** The caller's own part of the total. */
  ownShare: bigint;
  categories: GroupExpenseSummaryLine[];
  /** Who paid the expenses of the currency, most first. */
  payers: GroupExpenseSummaryPayer[];
}

export interface GroupExpenseSummary {
  from: Date;
  to: Date;
  currencies: GroupExpenseSummaryCurrency[];
  /** The categories the lines name, archived ones included. */
  categories: GroupCategory[];
}

export interface SummarizeGroupExpensesDependencies {
  groups: GroupRepository;
  summaries: GroupExpenseSummaryReader;
}

const CURRENCY_ORDER: readonly AccountCurrency[] = ['ARS', 'USD'];

function byTotalThenCategory(a: GroupExpenseSummaryLine, b: GroupExpenseSummaryLine): number {
  if (a.total !== b.total) return a.total > b.total ? -1 : 1;
  if (a.categoryId === b.categoryId) return 0;
  return a.categoryId < b.categoryId ? -1 : 1;
}

function byTotalThenMember(a: GroupExpenseSummaryPayer, b: GroupExpenseSummaryPayer): number {
  if (a.total !== b.total) return a.total > b.total ? -1 : 1;
  if (a.memberId === b.memberId) return 0;
  return a.memberId < b.memberId ? -1 : 1;
}

function currencyBlock(
  currency: AccountCurrency,
  rows: readonly ExpenseSummaryRow[],
  payerRows: readonly PayerSummaryRow[],
): GroupExpenseSummaryCurrency {
  const categories = rows
    .map((row) => ({
      categoryId: row.categoryId,
      total: row.total,
      count: row.count,
      ownShare: row.ownShare,
    }))
    .sort(byTotalThenCategory);
  const payers = payerRows
    .filter((row) => row.currency === currency)
    .map((row) => ({ memberId: row.memberId, total: row.total, count: row.count }))
    .sort(byTotalThenMember);
  return {
    currency,
    total: categories.reduce((sum, line) => sum + line.total, 0n),
    count: categories.reduce((sum, line) => sum + line.count, 0),
    ownShare: categories.reduce((sum, line) => sum + line.ownShare, 0n),
    categories,
    payers,
  };
}

export class SummarizeGroupExpenses {
  private readonly access: GroupAccess;

  constructor(private readonly deps: SummarizeGroupExpensesDependencies) {
    this.access = new GroupAccess(deps.groups);
  }

  /**
   * Any member; sums the whole range per currency, by category and by payer, never across
   * currencies.
   */
  async execute(
    userId: string,
    groupId: string,
    query: GroupExpenseSummaryQuery,
  ): Promise<GroupExpenseSummary> {
    const member = await this.access.member(userId, groupId);
    const from = new Date(query.from);
    const to = new Date(query.to);
    const range = {
      from,
      to,
      ...(query.payerMemberId === undefined ? {} : { payerMemberId: query.payerMemberId }),
    };
    const [rows, payerRows] = await Promise.all([
      this.deps.summaries.summarize(groupId, range, member.id),
      this.deps.summaries.summarizePayers(groupId, range),
    ]);
    const currencies = CURRENCY_ORDER.flatMap((currency) => {
      const own = rows.filter((row) => row.currency === currency);
      return own.length === 0 ? [] : [currencyBlock(currency, own, payerRows)];
    });
    const named = new Set(rows.map((row) => row.categoryId));
    const categories =
      named.size === 0
        ? []
        : (await this.deps.groups.listCategories(groupId)).filter((category) =>
            named.has(category.id),
          );
    return { from, to, currencies, categories };
  }
}
