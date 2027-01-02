import { localDayBounds } from '@pesly/shared';
import {
  convertRefunds,
  convertRows,
  groupAmountsByMonth,
  matchShareCategory,
  noGroupAmounts,
  type FlowPart,
  type FlowReader,
  type FlowWindow,
  type GroupAmounts,
} from '../../reports';
import type { AccessScope } from '../../shared/access';
import type { DueStatement } from '../domain/agenda';
import { foldMonthFlows, type FlowEntry } from '../domain/month-flows';
import { pendingCardOf, type PendingCard } from '../domain/pending-card';
import { changePercent, toJsonInt } from '../domain/percent';
import { monthPeriods } from '../domain/period';
import type { DashboardContext } from './dashboard-context';

export interface MonthFlowsDependencies {
  flows: FlowReader;
}

export interface MonthFlowsCategory {
  categoryId: string | null;
  name: string | null;
  defaultKey: string | null;
  amount: bigint;
  sharePercent: number;
}

export interface MonthFlowsInsight extends MonthFlowsCategory {
  changePercent: number | null;
}

export interface MonthGroups extends GroupAmounts {
  /** The changes of the month with the groups in both months. */
  change: { income: number | null; net: number | null };
  unconvertedCount: number;
}

export interface MonthFlowsResult {
  month: {
    from: string;
    to: string;
    expenses: bigint;
    income: bigint;
    net: bigint;
    change: { expenses: number | null; income: number | null; net: number | null };
    unconvertedShareCount: number;
    unconvertedInstallmentCount: number;
    unconvertedRefundCount: number;
    /** What the groups add; `income`, `net` and `change` leave it out. Null when there is nothing. */
    groups: MonthGroups | null;
    /** Still owed on the card statements due this month: money to pay, not spending (P-08). */
    pendingCard: PendingCard;
  };
  categories: MonthFlowsCategory[];
  insight: MonthFlowsInsight | null;
}

/** The rows of the narrower span a read was also asked about, with its sums in place of theirs. */
function partRows<Row extends { sum: bigint; count: number; part?: FlowPart }>(
  rows: readonly Row[],
): Row[] {
  return rows.flatMap(({ part, ...row }) => (part ? [{ ...(row as Row), ...part }] : []));
}

function jsonChange(current: bigint, previous: bigint): number | null {
  const change = changePercent(current, previous);
  return change === null ? null : toJsonInt(change);
}

/**
 * The month to date, its categories and the insight (FR-05 to FR-07, FR-12). The month-to-date and
 * the three complete months come from one wide read bucketed by month. What is spent is the rule
 * of the reports (P-08); what is owed on the cards is shown apart.
 */
export async function buildMonthFlows(
  deps: MonthFlowsDependencies,
  scope: AccessScope,
  context: DashboardContext,
  owedStatements: Promise<readonly DueStatement[]>,
): Promise<MonthFlowsResult> {
  const { flows } = deps;
  const { timeZone, displayCurrency } = context.preferences;
  const periods = monthPeriods(context.today);
  const historyFrom = `${periods.history[0] ?? periods.month}-01`;

  const main = localDayBounds(historyFrom, context.today, timeZone);
  const previous = localDayBounds(periods.previousFrom, periods.previousTo, timeZone);
  const mainWindow: FlowWindow = { ...main, timeZone };
  const previousWindow: FlowWindow = { ...previous, timeZone };

  const [
    personal,
    shares,
    previousPersonal,
    previousShares,
    installments,
    refunds,
    known,
    owed,
    lines,
  ] = await Promise.all([
    flows.personalRows(scope, mainWindow),
    flows.shareRows(scope, mainWindow),
    flows.personalRows(scope, previousWindow),
    flows.shareRows(scope, previousWindow),
    // The previous span is part of the wide one: one read answers both.
    flows.installmentRows(
      scope,
      { from: historyFrom, to: context.today },
      { from: periods.previousFrom, to: periods.previousTo },
    ),
    flows.refundRows(scope, mainWindow, previous),
    flows.topCategories(scope),
    owedStatements,
    flows.groupLines(scope),
  ]);
  const byId = new Map(known.map((category) => [category.id, category]));
  const requireKnown = (id: string): void => {
    if (!byId.has(id)) throw new RangeError(`Top-level category ${id} is missing`);
  };
  const periodOfMonth = (month: string): string | null => {
    if (month === periods.month) return 'current';
    return periods.history.includes(month) ? month : null;
  };

  const entries: FlowEntry[] = [];

  for (const { row, amount } of convertRows(personal, displayCurrency, 'throw').items) {
    const period = periodOfMonth(row.month);
    if (period === null) continue;
    if (row.type === 'expense') requireKnown(row.topCategoryId);
    entries.push({
      period,
      kind: row.type,
      categoryId: row.type === 'expense' ? row.topCategoryId : null,
      amount,
    });
  }
  for (const { row, amount } of convertRows(previousPersonal, displayCurrency, 'throw').items) {
    entries.push({ period: 'previous', kind: row.type, categoryId: null, amount });
  }

  const shareEntries = (rows: typeof shares, period: (month: string) => string | null) => {
    const converted = convertRows(rows, displayCurrency, 'count');
    for (const { row, amount } of converted.items) {
      const target = period(row.month);
      if (target === null) continue;
      entries.push({
        period: target,
        kind: 'expense',
        categoryId: matchShareCategory(
          { name: row.categoryName, defaultKey: row.categoryDefaultKey },
          known,
        ),
        amount,
      });
    }
    return converted.unconvertedCount;
  };
  const unconvertedShareCount = shareEntries(
    shares.filter((row) => row.month === periods.month),
    periodOfMonth,
  );
  shareEntries(
    shares.filter((row) => row.month !== periods.month),
    periodOfMonth,
  );
  shareEntries(previousShares, () => 'previous');

  // An installment purchase counts whole, on its purchase day.
  const installmentEntries = (
    rows: typeof installments,
    period: (month: string) => string | null,
  ): number => {
    const converted = convertRows(rows, displayCurrency, 'count');
    for (const { row, amount } of converted.items) {
      const target = period(row.month);
      if (target === null) continue;
      if (target !== 'previous') requireKnown(row.topCategoryId);
      entries.push({ period: target, kind: 'expense', categoryId: row.topCategoryId, amount });
    }
    return converted.unconvertedCount;
  };
  const unconvertedInstallmentCount = installmentEntries(
    installments.filter((row) => row.month === periods.month),
    periodOfMonth,
  );
  installmentEntries(
    installments.filter((row) => row.month !== periods.month),
    periodOfMonth,
  );
  installmentEntries(partRows(installments), () => 'previous');

  const refundEntries = (
    rows: typeof refunds,
    period: (month: string) => string | null,
  ): number => {
    const converted = convertRefunds(rows, displayCurrency);
    for (const { row, amount } of converted.items) {
      const target = period(row.month);
      if (target !== null) {
        entries.push({ period: target, kind: 'expense', categoryId: null, amount });
      }
    }
    return converted.unconvertedCount;
  };
  const unconvertedRefundCount = refundEntries(
    refunds.filter((row) => row.month === periods.month),
    periodOfMonth,
  );
  refundEntries(
    refunds.filter((row) => row.month !== periods.month),
    periodOfMonth,
  );
  refundEntries(partRows(refunds), () => 'previous');

  const fold = foldMonthFlows(entries, periods.history);
  const month = fold.current;
  const net = month.income - month.expenses;
  const previousNet = fold.previous.income - fold.previous.expenses;

  const current = localDayBounds(periods.first, context.today, timeZone);
  const groupsIn = (span: { from: Date; before: Date }, month: string) => {
    const { byMonth, unconvertedCount } = groupAmountsByMonth(
      lines,
      { ...span, timeZone },
      displayCurrency,
    );
    return { amounts: byMonth.get(month), unconvertedCount };
  };
  const nowGroups = groupsIn(current, periods.month);
  const beforeGroups = groupsIn(previous, periods.previousMonth);
  const withGroups = (income: bigint, spent: bigint, amounts = noGroupAmounts()) => ({
    income: income + amounts.received,
    net: income + amounts.received + amounts.compensated - spent - amounts.paidForOthers,
  });
  const nowTotals = withGroups(month.income, month.expenses, nowGroups.amounts);
  const beforeTotals = withGroups(
    fold.previous.income,
    fold.previous.expenses,
    beforeGroups.amounts,
  );
  const groups: MonthGroups | null =
    nowGroups.amounts === undefined &&
    beforeGroups.amounts === undefined &&
    nowGroups.unconvertedCount === 0
      ? null
      : {
          ...(nowGroups.amounts ?? noGroupAmounts()),
          change: {
            income: jsonChange(nowTotals.income, beforeTotals.income),
            net: jsonChange(nowTotals.net, beforeTotals.net),
          },
          unconvertedCount: nowGroups.unconvertedCount,
        };

  const describe = (categoryId: string | null) => {
    const category = categoryId === null ? undefined : byId.get(categoryId);
    return { categoryId, name: category?.name ?? null, defaultKey: category?.defaultKey ?? null };
  };

  return {
    month: {
      from: periods.first,
      to: context.today,
      expenses: month.expenses,
      income: month.income,
      net,
      change: {
        expenses: jsonChange(month.expenses, fold.previous.expenses),
        income: jsonChange(month.income, fold.previous.income),
        net: jsonChange(net, previousNet),
      },
      unconvertedShareCount,
      unconvertedInstallmentCount,
      unconvertedRefundCount,
      groups,
      pendingCard: pendingCardOf(owed, periods.first, periods.monthEnd),
    },
    categories: month.categories.map((row) => ({
      ...describe(row.categoryId),
      amount: row.amount,
      sharePercent: toJsonInt(row.sharePercent),
    })),
    insight: fold.insight
      ? {
          ...describe(fold.insight.categoryId),
          amount: fold.insight.amount,
          sharePercent: toJsonInt(fold.insight.sharePercent),
          changePercent:
            fold.insight.changePercent === null ? null : toJsonInt(fold.insight.changePercent),
        }
      : null,
  };
}
